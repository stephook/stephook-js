import type { Confirmation } from '@stephook/sdk';

export const confirm = ({ title, values, signal }: Confirmation) =>
  new Promise<boolean>((answer) => {
    const card = showCard({
      title,
      rows: values,
      onYes: () => answer(true),
      onNo: () => answer(false),
    });
    // The question is over, answered or not.
    signal.addEventListener('abort', () => card.close());
  });

// Your own code, as it is today.
declare function showCard(card: {
  title: string;
  rows: Confirmation['values'];
  onYes: () => void;
  onNo: () => void;
}): { close(): void };
