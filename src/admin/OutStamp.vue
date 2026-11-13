<script setup>
// 选考结束（out / 辞退 / 错过）时盖在卡片上的灰色印章，像闲鱼「已卖出」那种
defineProps({ label: { type: String, default: 'OUT' }, small: Boolean })
</script>

<template>
  <span class="stamp" :class="{ 'stamp--small': small }" :aria-label="label">
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="29" fill="none" stroke="currentColor" stroke-width="2.5" />
      <circle cx="32" cy="32" r="24" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="2.5 2.5" />
    </svg>
    <span class="stamp__text">{{ label }}</span>
  </span>
</template>

<style scoped>
.stamp {
  position: relative;
  display: inline-grid;
  place-items: center;
  width: 60px;
  height: 60px;
  color: #9a958f;
  transform: rotate(-14deg);
  flex: none;
  user-select: none;
}

.stamp svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.stamp__text {
  position: relative;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0;
}

.stamp--small {
  width: 34px;
  height: 34px;
}

.stamp--small .stamp__text {
  font-size: 8px;
}
</style>
