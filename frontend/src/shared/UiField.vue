<script lang="ts">
import { cloneVNode, defineComponent, h, useId } from 'vue'
export default defineComponent({
  props: { label: { type: String, required: true }, hint: String },
  setup(props, { slots }) {
    const id = useId()
    return () =>
      h('div', { class: 'field' }, [
        h('label', { for: id }, props.label),
        ...(slots.default?.() || []).map((node) =>
          (typeof node.type === 'string' && ['input', 'select', 'textarea'].includes(node.type)) ||
          (typeof node.type === 'object' && 'name' in node.type && node.type.name === 'Field')
            ? cloneVNode(node, { id, 'aria-describedby': props.hint ? id + '-hint' : undefined })
            : node,
        ),
        ...(props.hint ? [h('small', { id: id + '-hint' }, props.hint)] : []),
      ])
  },
})
</script>
