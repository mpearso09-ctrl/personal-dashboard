import { Saira } from 'next/font/google';
import './fitness-theme.css';

const saira = Saira({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-saira',
});

export default function FitnessLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${saira.variable} ${saira.className}`}>{children}</div>;
}
