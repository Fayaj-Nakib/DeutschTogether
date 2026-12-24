// Older curriculum rows sometimes include the article in german_word already.
export function vocabularyLabel({ article, german_word }) {
  const word = german_word.trim();
  const prefix = article?.trim();
  return prefix && !word.toLocaleLowerCase('de').startsWith(`${prefix.toLocaleLowerCase('de')} `)
    ? `${prefix} ${word}` : word;
}
