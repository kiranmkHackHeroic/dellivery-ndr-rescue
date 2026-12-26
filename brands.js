// Configuration is deliberately plain JSON so ops can review policies easily.
const languages = ['en', 'hi', 'hinglish', 'ta'];
const actions = ['reattempt', 'address', 'prepaid', 'rto'];
const defaultPolicy = { tone: 'friendly', languages, actions };

export function brandPolicy(brand) {
  const overrides = JSON.parse(process.env.BRAND_POLICIES_JSON || '{}');
  const custom = Object.hasOwn(overrides, brand) ? overrides[brand] : {};
  const supported = Array.isArray(custom.languages)
    ? custom.languages.filter((language) => languages.includes(language)) : languages;
  return {
    tone: custom.tone === 'formal' ? 'formal' : 'friendly',
    languages: supported.length ? supported : languages,
    actions: Array.isArray(custom.actions)
      ? custom.actions.filter((action) => actions.includes(action)) : actions,
  };
}

export function brandName(ndr) {
  return String(ndr.brand_id || ndr.brand?.id || ndr.brand || 'default').slice(0, 100);
}

export function policyLanguage(language, policy) {
  return policy.languages.includes(language) ? language : policy.languages[0];
}
