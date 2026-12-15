<template>
  <footer
    v-if="$page !== 1 && $frontmatter.layout !== 'cover'"
    class="absolute bottom-3 right-5 text-xs opacity-60 pointer-events-none select-none z-10"
  >
    <SlideCurrentNo /> / <SlidesTotal />
  </footer>
</template>
