import type { Metadata } from 'next';
import { linkPreview } from '@/features/about/brand';
import { fetchSharedReview, sharedReviewTexts } from '@/features/review/reviewSharePreview';
import { SharedReviewScreen } from '@/features/review/SharedReviewScreen';

interface Props {
  params: Promise<{ token: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const { title, description } = sharedReviewTexts(await fetchSharedReview(token));
  return {
    title,
    description,
    ...linkPreview(title, description),
    robots: { index: false },
  };
}

export default async function SharedReviewPage({ params }: Props) {
  const { token } = await params;
  return <SharedReviewScreen token={token} />;
}
