export const checkModeration = async (text: string) => {
    const badWords = ['hate', 'kill', 'slur'];
    const lower = text.toLowerCase();

    for (const word of badWords) {
        if (new RegExp('\\b' + word + '\\b', 'i').test(lower)) {
            return {
                flagged: true,
                reason: 'Content contains inappropriate language.',
                sanitized: text.replace(new RegExp('\\b' + word + '\\b', 'gi'), '*'.repeat(word.length))
            };
        }
    }
    return { flagged: false };
};
