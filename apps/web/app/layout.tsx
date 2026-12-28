import { JetBrains_Mono, Space_Grotesk } from 'next/font/google';
import { NuqsAdapter } from 'nuqs/adapters/next/app';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import 'pretendard/dist/web/variable/pretendardvariable.css';
import './globals.css';

/** 공유 미리보기 이미지의 절대 URL 기준. */
const SITE_URL = 'https://astro-simulator-web.vercel.app';
const SHARE_TITLE = '오늘의 태양계를 직접 둘러보세요';
const SHARE_DESCRIPTION = '설치 없이 웹에서 보는 3D 태양계';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'astro-simulator',
  description: '웹 기반 천체물리 시뮬레이터',
  // #1483 — 이미지는 `app/opengraph-image.png` 파일 규약이 붙인다 (대체 글은 `opengraph-image.alt.txt`).
  openGraph: {
    type: 'website',
    locale: 'ko_KR',
    siteName: 'astro-simulator',
    title: SHARE_TITLE,
    description: SHARE_DESCRIPTION,
  },
  twitter: { card: 'summary_large_image', title: SHARE_TITLE, description: SHARE_DESCRIPTION },
};

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-space-grotesk',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-jetbrains',
});

// (#908) i18n 제거 — 전 화면 한국어 하드코딩 상태(카탈로그 소비 0)라 locale 라우팅 없이 ko 단일 고정.
// /ko 하위호환 리다이렉트는 next.config.mjs redirects (308) 담당. 재도입 시 제거 커밋 revert 기점은 이슈 #908 코멘트 참조.
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="ko"
      className={`${spaceGrotesk.variable} ${jetbrainsMono.variable}`}
      data-mode="observe"
    >
      <body>
        <NuqsAdapter>{children}</NuqsAdapter>
      </body>
    </html>
  );
}
