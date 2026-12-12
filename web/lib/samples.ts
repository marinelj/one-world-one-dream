import 'server-only';

type Sample = {
  id: string; author: string; text: string; lang: string; city: string; country: string; region: string;
  lat: number; lon: number; color: string; symbols: string[]; figures: string[]; objects: string[];
  feelings: string[]; weather: string; signals: string[]; count: number; ts: string; p: unknown;
  tone: string; age: string; gender: string; job: string; likes: number;
};

/** The 1,000 sample dreams (data/dreams.json) as rows for the dreams table. */
export async function sampleRows() {
  const { default: samples } = (await import('@/public/data/dreams.json')) as unknown as { default: Sample[] };
  return samples.map(s => ({
    id: s.id,
    user_id: null,
    author_name: s.author,
    is_sample: true,
    is_public: true,
    text: s.text,
    lang: s.lang,
    tone: s.tone,
    city: s.city,
    country: s.country,
    region: s.region,
    lat: s.lat,
    lon: s.lon,
    color: s.color,
    symbols: s.symbols,
    figures: s.figures,
    objects: s.objects,
    feelings: s.feelings,
    weather: s.weather,
    signals: s.signals,
    times_dreamt: s.count,
    age_range: s.age || null,
    gender: s.gender || null,
    occupation: s.job || null,
    phrase: s.p,
    base_likes: s.likes,
    created_at: s.ts
  }));
}
