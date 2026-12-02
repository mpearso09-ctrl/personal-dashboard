import { redirect } from 'next/navigation';

// The food log now lives on the Fitness hub's Food tab.
export default async function NutritionRedirect({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const { date } = await searchParams;
  const day = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? `&date=${date}` : '';
  redirect(`/fitness?tab=food${day}`);
}
