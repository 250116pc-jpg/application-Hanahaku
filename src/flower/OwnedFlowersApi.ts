import { requestPhpJson } from '../auth/PhpApi';

export type OwnedFlowerProgress = {
  flowerId: number;
  acquiredAt: string;
  level: number;
  exp: string;
  skillLevel: number;
  skillExp: string;
};

export type OwnedFlowersResponse = {
  ok: true;
  flowerIds: number[];
  flowers: OwnedFlowerProgress[];
};

export async function requestOwnedFlowers(signal?: AbortSignal): Promise<OwnedFlowersResponse> {
  const result = await requestPhpJson<OwnedFlowersResponse>('flower/owned.php', {
    signal,
    cache: 'no-store',
    defaultError: '契約済みの花を読み込めません。',
  });
  if (!Array.isArray(result.flowerIds) ||
      !result.flowerIds.every(id => Number.isSafeInteger(id) && id > 0) ||
      !Array.isArray(result.flowers)) {
    throw new Error('契約済みの花のデータが正しくありません。');
  }
  const used = new Set<number>();
  const flowers = result.flowers.map(row => {
    if (!row ||
        !Number.isSafeInteger(row.flowerId) || row.flowerId < 1 || used.has(row.flowerId) ||
        !Number.isSafeInteger(row.level) || row.level < 1 ||
        !Number.isSafeInteger(row.skillLevel) || row.skillLevel < 1 ||
        typeof row.acquiredAt !== 'string' ||
        typeof row.exp !== 'string' || !/^[0-9]+$/.test(row.exp) ||
        typeof row.skillExp !== 'string' || !/^[0-9]+$/.test(row.skillExp)) {
      throw new Error('所持花の育成データが正しくありません。');
    }
    used.add(row.flowerId);
    return row;
  });
  return { ...result, flowers };
}
