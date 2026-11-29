<script setup lang="ts">
import { deviceGuide as d } from '../i18n/deviceGuide'
export interface GuidePicture {
  image: string
  alt: string
  caption: string
}
defineProps<{ picture: GuidePicture }>()
defineEmits<{ preview: [picture: GuidePicture, event: MouseEvent] }>()
</script>
<template>
  <figure>
    <button
      type="button"
      class="guide-photo"
      :aria-label="d.view + ' · ' + picture.alt"
      @click="$emit('preview', picture, $event)"
    >
      <img :src="'/guide/' + picture.image + '.png'" :alt="picture.alt" loading="lazy" />
    </button>
    <figcaption>{{ picture.caption }}</figcaption>
  </figure>
</template>
<style scoped>
figure {
  margin: 0;
}
.guide-photo {
  display: block;
  background: none;
  border: 0;
  padding: 0;
  cursor: zoom-in;
  max-width: 100%;
}
.guide-photo:focus-visible {
  outline: 3px solid var(--forest);
}
img {
  display: block;
  max-width: 100%;
  height: auto;
  border: 1px solid #d4dfd6;
  border-radius: 0.4rem;
}
figcaption {
  margin-top: 0.4rem;
  font-size: 0.9rem;
}
</style>
