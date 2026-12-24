import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// La base est un singleton résolu à l'import : le chemin doit être posé avant.
const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'musicarr-test-'));
process.env.DB_PATH = path.join(TMP_DIR, 'test.db');

type Db = import('better-sqlite3').Database;
type SaveAlbum = (
  artist: string,
  album: string,
  albumArtist: string,
  first: Record<string, unknown>,
  count: number,
  dir: string,
  tracks: Record<string, unknown>[],
) => number;
let db: Db;
let saveAlbum: SaveAlbum;

const DIR = path.join(path.sep, 'music', 'ABBA', 'Gold');
const A = path.join(DIR, 'a.flac');
const B = path.join(DIR, 'b.flac');

const piste = (filePath: string, title: string, number: number) => ({
  title, artist: 'ABBA', number, trackTotal: null, disc: 1, discTotal: null,
  duration: 180, bpm: null, isrc: null, quality: 'FLAC', bitrate: 900, filePath,
});
const scan = (...tracks: ReturnType<typeof piste>[]) =>
  saveAlbum('ABBA', 'Gold', 'ABBA', {}, tracks.length, DIR, tracks);
const pistes = () => db.prepare('SELECT title, number, path FROM tracks ORDER BY number, path').all();

before(async () => {
  db = (await import('../src/lib/db.ts')).default as unknown as Db;
  const { LibraryService } = await import('../src/services/library.ts');
  saveAlbum = (LibraryService as unknown as { saveAlbumTransaction: SaveAlbum }).saveAlbumTransaction;
});

beforeEach(() => {
  // L'artiste reste : le service garde son id en mémoire jusqu'à la fin d'un scan.
  db.exec('DELETE FROM tracks; DELETE FROM albums;');
});

test('deux fichiers qui échangent titre et numéro gardent chacun leur piste', () => {
  scan(piste(A, 'Waterloo', 1), piste(B, 'SOS', 2));
  scan(piste(A, 'SOS', 2), piste(B, 'Waterloo', 1));
  assert.deepEqual(pistes(), [
    { title: 'Waterloo', number: 1, path: B },
    { title: 'SOS', number: 2, path: A },
  ]);
});

test('la ligne d’un fichier disparu ne bloque pas celui qui prend sa place', () => {
  scan(piste(A, 'Waterloo', 1), piste(B, 'Waterloo (live)', 1));
  scan(piste(B, 'Waterloo', 1));
  assert.deepEqual(pistes(), [{ title: 'Waterloo', number: 1, path: B }]);
});

test('deux fichiers devenus identiques ne font pas échouer le scan, même rejoué', () => {
  scan(piste(A, 'Waterloo', 1), piste(B, 'SOS', 2));
  for (let i = 0; i < 2; i++) {
    scan(piste(A, 'Waterloo', 1), piste(B, 'Waterloo', 1));
    assert.deepEqual(pistes(), [{ title: 'Waterloo', number: 1, path: B }]);
  }
});
