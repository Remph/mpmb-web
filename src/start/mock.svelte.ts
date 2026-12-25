// MOCK: the open choices, from localStorage "mock.tiles".
const raw = JSON.parse(localStorage.getItem('mock.tiles') ?? '{}');
export const mock = $state({
  small: raw.small ?? false,
  look: (raw.look ?? 'low') as 'low' | 'select',
  numbers: raw.numbers ?? false,
  place: raw.place ?? '',
  values: (raw.values ?? {}) as Record<string, [string, string]>,
});
