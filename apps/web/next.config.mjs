/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  allowedDevOrigins: ['192.168.0.12'],
  // (#1443) Next 16.3+ 의 `next dev` 는 기본값에서 apps/web/AGENTS.md 를 만들고 매 기동마다 되살린다.
  // 에이전트 지침의 정본은 CLAUDE.md 이므로 두 블록 (문서 안내 · 업그레이드 알림) 생성을 모두 끈다.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // (#908) i18n 제거 후 /ko 하위호환 — 외부 북마크/공유 링크 영구 이전 (308 permanent).
  // 쿼리 파라미터 (?focus= 등) 는 Next.js redirects 가 자동 보존한다.
  async redirects() {
    return [
      { source: '/ko', destination: '/', permanent: true },
      { source: '/ko/:path*', destination: '/:path*', permanent: true },
    ];
  },
  // (#908) Next 16 Turbopack 기본 빌드 — 기존에는 next-intl plugin 이 turbopack 키를 주입해
  // webpack 설정과 공존했으나, plugin 제거 후 webpack 단독이면 fatal error. 빈 설정으로 명시.
  // (wasm 은 Turbopack 이 네이티브 지원 — webpack 블록은 --webpack 폴백 경로용 유지)
  turbopack: {},
  webpack: (config) => {
    config.experiments = {
      ...config.experiments,
      asyncWebAssembly: true,
      layers: true,
    };
    return config;
  },
};

export default nextConfig;
