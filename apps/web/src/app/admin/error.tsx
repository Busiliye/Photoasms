'use client';
import { ErrorState } from '@/components/ErrorState';

export default function Error(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <div className="px-4 py-10"><ErrorState {...props} /></div>;
}
