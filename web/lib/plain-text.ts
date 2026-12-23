/** Text pasted from a chat can bring its Markdown along: *stars* and [links](...). Only the words count.
 *  The film maker does the same with answers saved before this (plain_text in dreamclip/auto/pipeline.py). */
export function plainText(s: string): string {
  return s.replace(/\[([^[\]]+)\]\([^()\s]*\)/g, '$1').replace(/(\*{1,3})(?=\S)([^*]*?\S)\1(?!\*)/g, '$2');
}
