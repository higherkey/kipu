// Sends a feedback note and rating to the Kipu team (functions/api/feedback.ts).
// Voice recordings never leave the device.

export type FeedbackRating = 1 | 2 | 3;

export type RemoteFeedback = {
  gameId: string;
  gameName: string;
  text: string;
  rating?: FeedbackRating;
  website?: string;
};

export async function sendFeedback({ gameId, gameName, text, rating, website }: RemoteFeedback): Promise<boolean> {
  if (!text.trim() && rating === undefined) return false;
  try {
    const response = await fetch('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gameId,
        gameName,
        page: `${location.pathname}${location.hash}`.slice(0, 200),
        message: text.trim(),
        rating: rating ?? null,
        website: website ?? '',
      }),
    });
    return response.ok;
  } catch {
    return false;
  }
}
