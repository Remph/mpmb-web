import { expect, test } from 'vitest';
import type { Campaign, SyncApi } from './api.ts';
import { CampaignList } from './campaigns.svelte.ts';

const campaign = (id: number, name: string): Campaign => ({ id, name, group: '', gm: '', leads: false, players: [] });

test('an answer that comes after another player signed in is dropped', async () => {
  const answers: ((list: Campaign[]) => void)[] = [];
  const api = { campaigns: () => new Promise<Campaign[]>((resolve) => answers.push(resolve)) } as unknown as SyncApi;
  let player = 'Anna';
  const heard: string[] = [];
  const campaigns = new CampaignList(
    api,
    () => player,
    (whose, list) => heard.push(`${whose}: ${list.map((one) => one.name).join(', ')}`),
  );
  const annas = campaigns.refresh();
  player = 'Bram';
  const brams = campaigns.refresh();
  answers[1]?.([campaign(7, 'The Salt Road')]);
  await brams;
  answers[0]?.([campaign(3, 'Ashfall')]);
  await annas;
  expect(campaigns.list?.map((one) => one.name)).toEqual(['The Salt Road']);
  expect(heard).toEqual(['Bram: The Salt Road']);
});
