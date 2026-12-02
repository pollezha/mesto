// Состав страницы «Услуги»: блоки и пункты (ключи словаря services.blocks.*) — порядок DOM как в «Контенте».
// Используется app/pages/services.vue и микроразметкой (usePageSeo → knowsAbout).
export const serviceBlocks = [
  { id: 'branding', items: ['fullBranding', 'rebranding', 'logo', 'brandbook'] },
  { id: 'marketing', items: ['communicationStrategy', 'social', 'adCreatives'] },
  { id: 'interfaces', items: ['platforms', 'mobileApps', 'websites'] },
  { id: 'support', items: ['consultation', 'support'] },
] as const
