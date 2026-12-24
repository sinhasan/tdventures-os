import { useEffect, useState } from 'react';
import {
  Director,
  getDataroomLink,
  getDirectors,
  removeDirectorPhoto,
  saveDataroomLink,
  saveDirector,
  saveDirectorPhoto
} from '../lib/conversionApi';

const MAX_DIRECTORS = 10;
const PHOTO_TARGET_BYTES = 40 * 1024;
const MAX_INPUT_BYTES = 10 * 1024 * 1024;

type Card = {
  name: string;
  role: string;
  stake: string;
  photoUrl: string | null;
  note: string;
  failed: boolean;
  busy: boolean;
};

const blank = (): Card => ({
  name: '', role: '', stake: '', photoUrl: null,
  note: '', failed: false, busy: false
});

const reason = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong';

/** Shrinks a photo in the browser and returns it as base64 JPEG. */
async function shrinkPhoto(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error('Use a JPG, PNG or WebP image.');
  try {
    let side = 256;
    for (let attempt = 0; attempt < 6; attempt++) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('This browser cannot resize photos.');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.85, 0.7, 0.55]) {
        const url = canvas.toDataURL('image/jpeg', quality);
        const data = url.slice(url.indexOf(',') + 1);
        if (data.length * 0.75 <= PHOTO_TARGET_BYTES) return data;
      }
      side = Math.round(side * 0.75);
    }
  } finally {
    bitmap.close();
  }
  throw new Error('Could not make this photo small enough.');
}

const field =
  'mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100';
const button =
  'rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200 disabled:opacity-50';

export default function DirectorsDataroom() {
  const [tab, setTab] = useState<'directors' | 'dataroom'>('directors');
  const [cards, setCards] = useState<Card[] | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [linkNote, setLinkNote] = useState('');
  const [directorError, setDirectorError] = useState('');

  useEffect(() => {
    getDirectors()
      .then((saved: Director[]) => {
        // Array position is the slot number on the server.
        const top = saved.reduce((max, d) => Math.max(max, d.index), 1);
        setCards(Array.from({ length: top + 1 }, (_, index) => {
          const d = saved.find(item => item.index === index);
          if (!d) return blank();
          return {
            ...blank(),
            name: d.name,
            role: d.role,
            stake: typeof d.stake === 'number' ? String(d.stake) : '',
            photoUrl: d.photoUrl
          };
        }));
      })
      .catch(error => setDirectorError(reason(error)));

    getDataroomLink()
      .then(setLink)
      .catch(error => setLinkNote(reason(error)));
  }, []);

  const patch = (index: number, change: Partial<Card>) =>
    setCards(current =>
      current && current.map((card, i) => (i === index ? { ...card, ...change } : card))
    );

  const total = (cards || []).reduce((sum, card) => sum + (Number(card.stake) || 0), 0);

  async function run(index: number, work: () => Promise<Partial<Card>>) {
    patch(index, { busy: true, note: '', failed: false });
    try {
      patch(index, { ...(await work()), busy: false });
    } catch (error) {
      patch(index, { busy: false, failed: true, note: reason(error) });
    }
  }

  function save(index: number, card: Card) {
    run(index, async () => {
      const name = card.name.trim();
      const role = card.role.trim();
      const stake = Number(card.stake);
      if (!name || !role || card.stake.trim() === '') {
        throw new Error('Fill in name, role and stake.');
      }
      if (!(stake >= 0 && stake <= 100)) {
        throw new Error('Stake must be between 0 and 100.');
      }
      await saveDirector(index, { name, role, stake: Math.round(stake * 100) / 100 });
      return { note: 'Saved' };
    });
  }

  function upload(index: number, file: File | undefined) {
    if (!file) return;
    run(index, async () => {
      if (file.size > MAX_INPUT_BYTES) throw new Error('Photo must be 10 MB or smaller.');
      const photoUrl = await saveDirectorPhoto(index, await shrinkPhoto(file));
      return { photoUrl, note: 'Photo saved' };
    });
  }

  function removePhoto(index: number) {
    run(index, async () => {
      await removeDirectorPhoto(index);
      return { photoUrl: null, note: 'Photo removed' };
    });
  }

  async function saveLink() {
    setLinkNote('');
    const value = (link || '').trim();
    if (value && !value.startsWith('https://')) {
      setLinkNote('The link must start with https://');
      return;
    }
    try {
      setLink(await saveDataroomLink(value));
      setLinkNote('Saved');
    } catch (error) {
      setLinkNote(reason(error));
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
      <div className="flex gap-2">
        {(['directors', 'dataroom'] as const).map(id => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`${button} ${tab === id ? 'bg-purple-600 text-white' : ''}`}
          >
            {id === 'directors' ? 'Directors' : 'Dataroom'}
          </button>
        ))}
      </div>

      {tab === 'directors' && (
        <>
          <p className={`text-xs ${total > 100 ? 'text-red-400' : 'text-slate-400'}`}>
            Total stake {Math.round(total * 100) / 100}% of 100%
          </p>
          {directorError && <p className="text-xs text-red-400">{directorError}</p>}
          {!cards && !directorError && <p className="text-xs text-slate-400">Loading…</p>}

          {cards && (
            <div className="grid gap-4 md:grid-cols-2">
              {cards.map((card, index) => (
                <div key={index} className="flex gap-4 rounded-xl border border-slate-800 p-4">
                  <div className="w-24 shrink-0 text-xs">
                    {card.photoUrl ? (
                      <img
                        src={card.photoUrl}
                        alt={card.name || `Director ${index + 1}`}
                        className="h-24 w-24 rounded-lg object-cover"
                      />
                    ) : (
                      <div className="flex h-24 w-24 items-center justify-center rounded-lg bg-slate-800 text-slate-500">
                        No photo
                      </div>
                    )}
                    <label className="mt-2 block cursor-pointer text-purple-400">
                      {card.photoUrl ? 'Replace photo' : 'Upload photo'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        disabled={card.busy}
                        onChange={event => {
                          upload(index, event.target.files?.[0]);
                          event.target.value = '';
                        }}
                      />
                    </label>
                    {card.photoUrl && (
                      <button type="button" className="mt-1 text-red-400" onClick={() => removePhoto(index)}>
                        Remove
                      </button>
                    )}
                  </div>

                  <div className="flex-1 space-y-2 text-xs text-slate-400">
                    <label className="block">
                      Director {index + 1} name
                      <input className={field} value={card.name} maxLength={120}
                        onChange={e => patch(index, { name: e.target.value, note: '' })} />
                    </label>
                    <label className="block">
                      Role
                      <input className={field} value={card.role} maxLength={120}
                        onChange={e => patch(index, { role: e.target.value, note: '' })} />
                    </label>
                    <label className="block">
                      Stake (%)
                      <input className={field} type="number" min={0} max={100} step={0.01} value={card.stake}
                        onChange={e => patch(index, { stake: e.target.value, note: '' })} />
                    </label>
                    <button type="button" className={button} disabled={card.busy} onClick={() => save(index, card)}>
                      {card.busy ? 'Saving…' : 'Save'}
                    </button>
                    {card.note && (
                      <p className={card.failed ? 'text-red-400' : 'text-emerald-400'}>{card.note}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {cards && (
            <button
              type="button"
              className={button}
              disabled={cards.length >= MAX_DIRECTORS}
              onClick={() => setCards([...cards, blank()])}
            >
              + Add director
            </button>
          )}
        </>
      )}

      {tab === 'dataroom' && (
        <div className="max-w-xl space-y-3 text-xs text-slate-400">
          <label className="block">
            Dataroom link
            <input
              className={field}
              type="url"
              placeholder="https://"
              value={link || ''}
              disabled={link === null}
              onChange={e => { setLink(e.target.value); setLinkNote(''); }}
            />
          </label>
          <button type="button" className={button} disabled={link === null} onClick={saveLink}>
            Save link
          </button>
          {linkNote && (
            <p className={linkNote === 'Saved' ? 'text-emerald-400' : 'text-red-400'}>{linkNote}</p>
          )}
        </div>
      )}
    </section>
  );
}
