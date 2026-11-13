<script setup>
// 眼睛图标：off = 已隐藏（带斜线）
defineProps({ off: { type: Boolean, default: false } })
</script>

<template>
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
    <circle cx="12" cy="12" r="3" />
    <path v-if="off" d="M3 3l18 18" />
  </svg>
</template>
