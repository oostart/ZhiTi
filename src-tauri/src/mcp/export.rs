use super::tools::Tool;
use crate::error;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashSet;

pub const KEY: &str = "export.agentDraft";
const MAX_QUESTIONS: usize = 1000;

pub fn tools() -> [Tool; 3] {
    [
        Tool {
            name: "export_candidates",
            description: "组卷选题。按学科、年级、试卷、题型、难度和题干或知识点关键词筛选，按录入顺序分页返回简短题干及是否有文档和答案。PDF 优先选择 hasContent=true。用 question_get 查看详情。",
            schema: json!({
                "type":"object","additionalProperties":false,
                "properties":{
                    "paperId":{"type":"integer","minimum":1},
                    "questionIds":{"type":"array","minItems":1,"maxItems":1000,"items":{"type":"integer","minimum":1},"description":"只在指定题号内筛选，范围较大时分批查询"},
                    "subject":{"type":"string"}, "grade":{"type":"string"},
                    "questionType":{"type":"string"}, "keyword":{"type":"string"},
                    "difficulty":{"type":"integer","minimum":1,"maximum":4,"description":"1 简单，2 中等，3 很难，4 易错题"},
                    "hasContent":{"type":"boolean"},
                    "limit":{"type":"integer","minimum":1,"maximum":100,"default":30},
                    "offset":{"type":"integer","minimum":0}
                }
            }),
        },
        Tool {
            name:"export_set_draft",
            description:"按 questionIds 的顺序生成或替换最新 Agent 组卷草稿并通知知题。只能使用已有题号且不能重复。不会覆盖手动选题或写出文件，用户在组卷导出中应用并保存。",
            schema:json!({
                "type":"object","additionalProperties":false,"required":["title","questionIds"],
                "properties":{
                    "title":{"type":"string","minLength":1,"maxLength":120},
                    "subtitle":{"type":"string","maxLength":240},
                    "questionIds":{"type":"array","uniqueItems":true,"minItems":1,"maxItems":MAX_QUESTIONS,"items":{"type":"integer","minimum":1}},
                    "showAnswer":{"type":"boolean","default":false},
                    "showNumber":{"type":"boolean","default":false},
                    "format":{"enum":["pdf","zip"],"default":"pdf"}
                }
            }),
        },
        Tool {name:"export_get_draft",description:"读取最新 Agent 组卷草稿（不包含用户手动调整）。无草稿时 draft 为空。",schema:json!({"type":"object","properties":{}})}
    ]
}

#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
struct Filters {
    subject: Option<String>,
    grade: Option<String>,
    paper_id: Option<i64>,
    question_ids: Option<Vec<i64>>,
    question_type: Option<String>,
    keyword: Option<String>,
    difficulty: Option<i64>,
    has_content: Option<bool>,
    limit: Option<i64>,
    offset: i64,
}

pub fn candidates(conn: &Connection, args: &Value) -> Result<Value, String> {
    let f: Filters = serde_json::from_value(args.clone()).map_err(error)?;
    let limit = f.limit.unwrap_or(30);
    if !(1..=100).contains(&limit)
        || f.offset < 0
        || f.paper_id.is_some_and(|id| id < 1)
        || f.difficulty.is_some_and(|n| !(1..=4).contains(&n))
    {
        return Err("检查筛选参数，limit 为 1–100，offset 不得为负，难度为 1–4".into());
    }
    if f.question_ids.as_ref().is_some_and(|ids| {
        ids.is_empty() || ids.len() > MAX_QUESTIONS || ids.iter().any(|id| *id <= 0)
    }) {
        return Err("选题范围需包含 1–1000 个正整数题号".into());
    }
    let ids = f.question_ids.map(|ids| json!(ids).to_string());
    let sql = r#"SELECT q.id, q.paper_id, p.subject, p.grade, q.question_type, q.difficulty,
            substr(q.text,1,180), q.knowledge, q.has_content, length(trim(q.answer)) > 0
            FROM questions q LEFT JOIN papers p ON p.id=q.paper_id
            WHERE (?1 IS NULL OR p.subject=?1) AND (?2 IS NULL OR p.grade=?2)
            AND (?3 IS NULL OR q.paper_id=?3) AND (?4 IS NULL OR q.question_type=?4)
            AND (?5 IS NULL OR q.difficulty=?5) AND (?6 IS NULL OR q.has_content=?6)
            AND (?7 IS NULL OR instr(lower(q.text),lower(?7)) OR instr(lower(q.knowledge),lower(?7)))
            AND (?10 IS NULL OR q.id IN (SELECT value FROM json_each(?10)))
            ORDER BY q."order", q.id LIMIT ?8 OFFSET ?9"#;
    let mut stmt = conn.prepare(sql).map_err(error)?;
    let bindings = params![
        f.subject,
        f.grade,
        f.paper_id,
        f.question_type,
        f.difficulty,
        f.has_content,
        f.keyword,
        limit + 1,
        f.offset,
        ids
    ];
    let rows = stmt.query_map(bindings, |row| {
        let knowledge=serde_json::from_str::<Vec<String>>(&row.get::<_,String>(7)?).unwrap_or_default();
        Ok(json!({
            "id":row.get::<_,i64>(0)?, "paperId":row.get::<_,Option<i64>>(1)?,
            "subject":row.get::<_,Option<String>>(2)?, "grade":row.get::<_,Option<String>>(3)?,
            "questionType":row.get::<_,String>(4)?, "difficulty":row.get::<_,i64>(5)?,
            "preview":row.get::<_,String>(6)?, "knowledge":knowledge, "hasContent":row.get::<_,bool>(8)?, "hasAnswer":row.get::<_,bool>(9)?
        }))
    }).map_err(error)?;
    let mut items = rows.collect::<Result<Vec<_>, _>>().map_err(error)?;
    let more = items.len() > limit as usize;
    items.truncate(limit as usize);
    Ok(json!({"items":items, "hasMore":more}))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Draft {
    title: String,
    question_ids: Vec<i64>,
    #[serde(default)]
    subtitle: String,
    #[serde(default)]
    show_answer: bool,
    #[serde(default)]
    show_number: bool,
    format: Option<String>,
}

pub fn set_draft(conn: &mut Connection, args: &Value) -> Result<Value, String> {
    let d: Draft = serde_json::from_value(args.clone()).map_err(error)?;
    let format = d.format.as_deref().unwrap_or("pdf");
    if !matches!(format, "pdf" | "zip")
        || d.title.trim().is_empty()
        || d.title.chars().count() > 120
        || d.subtitle.chars().count() > 240
    {
        return Err(
            "请提供有效的标题（1–120 字）、副标题（最多 240 字）和格式（pdf 或 zip）".into(),
        );
    }
    if !(1..=MAX_QUESTIONS).contains(&d.question_ids.len()) {
        return Err(format!("每份草稿需选择 1–{MAX_QUESTIONS} 道题"));
    }
    let tx = conn.transaction().map_err(error)?;
    let mut seen = HashSet::new();
    let mut missing_content = 0;
    let mut missing_answers = 0;
    {
        let mut stmt = tx
            .prepare("SELECT has_content, answer FROM questions WHERE id=?1")
            .map_err(error)?;
        for &id in &d.question_ids {
            if !(1..=9_007_199_254_740_991).contains(&id) || !seen.insert(id) {
                return Err(format!("题号无效或重复：{id}"));
            }
            let (has_content, answer) = stmt
                .query_row([id], |row| {
                    Ok((row.get::<_, bool>(0)?, row.get::<_, String>(1)?))
                })
                .optional()
                .map_err(error)?
                .ok_or_else(|| format!("题目不存在：{id}"))?;
            if !has_content {
                missing_content += 1;
            }
            if answer.trim().is_empty() {
                missing_answers += 1;
            }
        }
    }
    let draft = json!({"title":d.title.trim(),"subtitle":d.subtitle.trim(),"format":format,
        "showAnswer":d.show_answer,"showNumber":d.show_number,"questionIds":d.question_ids});
    tx.execute("INSERT INTO settings(key,value) VALUES(?1,?2) ON CONFLICT(key) DO UPDATE SET value=excluded.value",params![KEY,draft.to_string()]).map_err(error)?;
    tx.commit().map_err(error)?;
    Ok(
        json!({"count":seen.len(),"missingContent":missing_content,"missingAnswers":missing_answers,"status":"draft","message":"草稿已送达知题，请在题库 → 组卷导出 → Agent 组卷中应用草稿并保存。"}),
    )
}

pub fn get_draft(conn: &Connection) -> Result<Value, String> {
    let raw: Option<String> = conn
        .query_row("SELECT value FROM settings WHERE key=?1", [KEY], |row| {
            row.get(0)
        })
        .optional()
        .map_err(error)?;
    let draft = raw
        .map(|s| serde_json::from_str::<Value>(&s))
        .transpose()
        .map_err(error)?;
    Ok(json!({"draft":draft}))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn library() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        crate::db::ensure_schema(&conn).unwrap();
        conn.execute_batch(
            "INSERT INTO papers(id,subject,grade) VALUES(1,'数学','初一');
        INSERT INTO questions(id,paper_id,text,knowledge,has_content,answer) VALUES
        (1,1,'ABC','[\"方程\"]',1,'2'), (2,1,'第二题','[]',0,''),(3,NULL,'其他','[]',0,'');",
        )
        .unwrap();
        conn
    }
    #[test]
    fn filters_and_pages_without_returning_answers() {
        let c = library();
        let first = candidates(&c, &json!({"subject":"数学","limit":1})).unwrap();
        assert_eq!(first["hasMore"], true);
        assert!(first["items"][0].get("answer").is_none());
        let second = candidates(&c, &json!({"subject":"数学","limit":1,"offset":1})).unwrap();
        assert_eq!(second["items"][0]["id"], 2);
        assert_eq!(second["hasMore"], false);
        for word in ["方程", "abc"] {
            let page = candidates(
                &c,
                &json!({"keyword":word,"hasContent":true,"grade":"初一"}),
            )
            .unwrap();
            assert_eq!(page["items"][0]["id"], 1);
        }
        let scoped = candidates(&c, &json!({"questionIds":[2,3],"subject":"数学"})).unwrap();
        assert_eq!(scoped["items"].as_array().unwrap().len(), 1);
        assert_eq!(scoped["items"][0]["id"], 2);
        assert!(candidates(&c, &json!({"questionIds":[]})).is_err());
        assert!(candidates(&c, &json!({"limit":-1})).is_err());
    }
    #[test]
    fn preserves_order_and_keeps_previous_draft_on_error() {
        let mut c = library();
        assert!(get_draft(&c).unwrap()["draft"].is_null());
        let ok = set_draft(
            &mut c,
            &json!({"title":"练习","questionIds":[2,1],"showAnswer":true}),
        )
        .unwrap();
        assert_eq!(ok["missingAnswers"], 1);
        assert_eq!(ok["missingContent"], 1);
        for ids in [
            json!([]),
            json!([1, 1]),
            json!([1, 99]),
            json!([-2]),
            json!(["1"]),
        ] {
            assert!(set_draft(&mut c, &json!({"title":"新卷","questionIds":ids})).is_err());
        }
        assert!(set_draft(
            &mut c,
            &json!({"title":"新卷","questionIds":[1],"format":"docx"})
        )
        .is_err());
        let saved = &get_draft(&c).unwrap()["draft"];
        assert_eq!(saved["questionIds"], json!([2, 1]));
        assert_eq!(saved["format"], "pdf");
        assert_eq!(saved["showAnswer"], true);
    }
}
