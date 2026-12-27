import { execFileSync } from 'node:child_process';
import { expect, rule, test, type Yuyu } from './app.ts';

// 輸出很吃電腦，一個一個來；同時輸出只會互相拖慢。
test.describe.configure({ mode: 'default' });

interface Stream { codec_type: string; codec_name: string; width?: number; height?: number; avg_frame_rate: string; nb_read_packets: string }
/** 用另一套工具讀輸出的檔案，不靠 App 自己說的。 */
function inspect(file: string) {
  const out = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_packets', '-show_format', '-show_streams', '-of', 'json', file], { encoding: 'utf8' })) as { streams: Stream[]; format: { duration: string; format_name: string } };
  const [video, audio] = ['video', 'audio'].map((t) => out.streams.find((s) => s.codec_type === t));
  return { format: out.format.format_name, seconds: Number(out.format.duration), video: video!, audio: audio! };
}
async function choose(y: Yuyu, quality: string, fps: string) {
  await y.closePanel();
  await y.button('輸出').click();
  await y.page.getByRole('radiogroup', { name: '畫質' }).getByRole('radio', { name: quality }).click();
  await y.page.getByRole('radiogroup', { name: '每秒格數' }).getByRole('radio', { name: fps }).click();
  await y.button('開始輸出').click();
}
async function finish(y: Yuyu): Promise<string> {
  await expect(y.page.getByRole('dialog')).toContainText('影片做好了', { timeout: 200_000 });
  await y.page.getByRole('dialog').getByRole('button', { name: '完成' }).click();
  const made = y.exported('.mp4');
  expect(made).toHaveLength(1);
  return made[0];
}

for (const [quality, fps, width, height] of [['1080p', '30', 1080, 1920], ['720p', '60', 720, 1280]] as const)
  test(`輸出 ${quality}、每秒 ${fps} 格`, rule('OUT-01'), async ({ yuyu }) => {
    await yuyu.create('海邊.mp4', '公園.mp4');
    await yuyu.selectClip(1);
    await yuyu.seek(10);
    await yuyu.button('刪右側').click();
    await yuyu.selectClip(0);
    await yuyu.seek(3);
    await yuyu.button('刪右側').click();
    const length = await yuyu.length();
    expect(length).toBeGreaterThan(3);
    yuyu.clearExports();
    await choose(yuyu, quality, fps);
    const file = inspect(await finish(yuyu));
    expect(file.format).toContain('mp4');
    expect([file.video.codec_name, file.audio.codec_name]).toEqual(['h264', 'aac']);
    expect([file.video.width, file.video.height]).toEqual([width, height]);
    const [a, b] = file.video.avg_frame_rate.split('/').map(Number);
    expect(a / b).toBeCloseTo(Number(fps), 1);
    expect(Math.abs(Number(file.video.nb_read_packets) - length * Number(fps))).toBeLessThanOrEqual(2);
    expect(Math.abs(file.seconds - length), `檔案 ${file.seconds} 秒，時間軸 ${length} 秒`).toBeLessThanOrEqual(0.1);
  });

test('輸出到一半可以取消，之後還能再輸出', rule('OUT-02'), async ({ yuyu }) => {
  await yuyu.create('海邊.mp4');
  await yuyu.addText('小魚');
  const project = await yuyu.project();
  yuyu.clearExports();
  await choose(yuyu, '1080p', '60');
  // 只是等它真的開始輸出。電腦很忙時要十幾秒，這裡不檢查速度。
  await expect.poll(async () => Number(await yuyu.page.getByRole('progressbar').getAttribute('aria-valuenow')), { timeout: 60_000 }).toBeGreaterThan(2);
  await yuyu.button('取消輸出').click();
  await expect(yuyu.page.getByRole('dialog')).toHaveCount(0);
  await expect(yuyu.clips).toHaveCount(1);
  const { clips, items, tracks } = await yuyu.project();
  expect({ clips, items, tracks }).toEqual({ clips: project.clips, items: project.items, tracks: project.tracks });
  await choose(yuyu, '720p', '24');
  expect(inspect(await finish(yuyu)).video.codec_name).toBe('h264');
});

test('輸出時連按 Esc，進度視窗還在，也還能取消', rule('OUT-06'), async ({ yuyu }) => {
  await yuyu.create('海邊.mp4');
  await choose(yuyu, '1080p', '60');
  const progress = yuyu.page.getByRole('progressbar');
  await expect(progress).toBeVisible();
  for (let i = 0; i < 4; i++) { await yuyu.page.keyboard.press('Escape'); await yuyu.page.waitForTimeout(100); }
  await expect(progress).toBeVisible();
  await yuyu.button('取消輸出').click();
  await expect(yuyu.page.getByRole('dialog')).toHaveCount(0);
});
