import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: '- **QUESTOU!** — Jogue com seus amigos', description: 'Jogo de adivinhação multiplayer em salas privadas.' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="pt-BR"><body>{children}</body></html>; }
