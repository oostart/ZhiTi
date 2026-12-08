<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ui } from '../../../store'
import { getDbInfo, type DbInfo } from '../../../utils/storage'
import { APP_VERSION } from '../../../constants'

/** 设置弹窗「关于」分区：版本信息与模型配置提示。 */

const dbInfo = ref<DbInfo | null>(null)

onMounted(async () => {
  try {
    dbInfo.value = await getDbInfo()
  } catch {
    dbInfo.value = null
  }
})
</script>

<template>
  <div class="section">
    <div class="about-row">
      <span>版本</span><strong>{{ APP_VERSION }}</strong>
    </div>
    <div class="about-row">
      <span>数据格式</span><strong>v{{ dbInfo?.schemaVersion ?? '—' }}</strong>
    </div>
    <div class="about-row"><span>应用标识</span><strong>com.studysi.zhiti</strong></div>
    <div class="about-row"><span>模型接入</span><strong>OpenAI 兼容协议</strong></div>

    <div class="row">
      <div class="row-main">
        <div class="row-title">快捷键</div>
        <div class="hint">查看全部快捷键说明</div>
      </div>
      <button class="btn btn-sm" @click="ui.helpOpen = true">查看快捷键</button>
    </div>

    <div class="tips-block">
      <div class="row-title">模型配置提示</div>
      <ul class="tips">
        <li>识别题目、答案与图形需要模型勾选「图片」输入；纯文本模型只适合知识点与题目理解。</li>
        <li>内置目录只提供端点与协议；模型目录初始为空，需「获取可用模型」或手动添加。</li>
        <li>「获取可用模型」会实时询问服务商接口，列表以账号实际可用模型为准。</li>
        <li>密钥保存在系统凭据管理器；设置里只保留引用，删除服务商时会一并删除它的密钥。</li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.section {
  display: flex;
  flex-direction: column;
}

.about-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 0;
  font-size: 13px;
  color: var(--zt-label-tertiary);
  border-bottom: var(--zt-hairline) solid var(--zt-border-l2);
}

.about-row:first-child {
  border-top: var(--zt-hairline) solid var(--zt-border-l2);
}

.about-row strong {
  color: var(--zt-label-primary);
  font-weight: 500;
}

.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 0;
}

.row-main {
  min-width: 0;
}

.row-title {
  font-size: 13px;
  font-weight: 500;
  line-height: 1.5;
  color: var(--zt-label-primary);
}

.hint {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--zt-label-tertiary);
}

.tips-block {
  padding-top: 12px;
  border-top: var(--zt-hairline) solid var(--zt-border-l2);
}

.tips {
  margin: 8px 0 0;
  padding-left: 18px;
  color: var(--zt-label-secondary);
  font-size: 12.5px;
  line-height: 1.9;
}
</style>
