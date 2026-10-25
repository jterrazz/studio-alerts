/** Text from a label or an annotation, made inert for Slack mrkdwn: `&`, `<` and `>` are its only control characters. */
export function escapeMrkdwn(text: string): string {
    return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

/** An instant each reader sees in their own time zone, `format` in Slack's date tokens, the ISO text where a client cannot render it. */
export function slackDate(instant: Date, format: string): string {
    return `<!date^${Math.floor(instant.getTime() / 1000)}^${format}|${instant.toISOString()}>`;
}
