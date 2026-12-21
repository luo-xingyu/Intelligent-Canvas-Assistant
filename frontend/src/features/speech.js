// Lazy import: the speech model is fetched only after the student's confirmation.
let pipeline;
export async function recognize(file, report) {
  const context = new AudioContext({ sampleRate: 16000 });
  let audio;
  try {
    audio = await context.decodeAudioData(await file.arrayBuffer());
  } finally {
    await context.close();
  }
  const { pipeline: load, env } = await import("@huggingface/transformers");
  env.allowLocalModels = false;
  env.backends.onnx.wasm.numThreads = 1;
  pipeline ??= await load(
    "automatic-speech-recognition",
    "onnx-community/whisper-tiny",
    {
      dtype: "q8",
      device: "wasm",
      progress_callback: (e) => {
        if (e.status === "progress")
          report("下载语音组件 " + Math.round(e.progress) + "%");
      },
    },
  );
  const raw = audio.getChannelData(0),
    rows = [];
  for (let i = 0; i < raw.length; i += 16000 * 25) {
    report("正在转写 " + Math.floor((i / raw.length) * 100) + "%");
    const r = await pipeline(raw.slice(i, i + 16000 * 25), {
      language: "chinese",
      task: "transcribe",
      return_timestamps: true,
      no_repeat_ngram_size: 4,
      max_new_tokens: 100,
    });
    for (const cue of r.chunks)
      if (cue.text.trim())
        rows.push([i / 16000 + (cue.timestamp[0] || 0), cue.text.trim()]);
  }
  return rows;
}
