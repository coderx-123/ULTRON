const API_BASE = 'http://127.0.0.1:5000';

const FALLBACK_RECOMMENDED = [
  {
    id: 'llama3.2:3b',
    name: 'Llama 3.2 3B (Fast & Light)',
    source: 'ollama',
    min_ram_gb: 4,
    size: '~2.0 GB',
    desc: 'Best for laptops with 4–8 GB RAM.'
  },
  {
    id: 'phi4-mini',
    name: 'Phi-4 Mini (Compact Reasoning)',
    source: 'ollama',
    min_ram_gb: 4,
    size: '~2.5 GB',
    desc: 'Strong reasoning in a small footprint.'
  },
  {
    id: 'qwen2.5-coder:7b',
    name: 'Qwen 2.5 Coder 7B',
    source: 'ollama',
    min_ram_gb: 8,
    size: '~4.7 GB',
    desc: 'Best local coding & debugging model for 8–16 GB RAM.'
  },
  {
    id: 'hf.co/bartowski/Llama-3.2-3B-Instruct-GGUF:Q4_K_M',
    name: 'Hugging Face: Llama 3.2 3B (GGUF)',
    source: 'huggingface',
    min_ram_gb: 4,
    size: '~2.0 GB',
    desc: 'Direct GGUF pull from Hugging Face Hub via Ollama.'
  }
];

export async function checkLocalModels() {
  try {
    const res = await fetch(`${API_BASE}/api/models/status`, {
      method: 'GET'
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } catch {
    return {
      ram_gb: null,
      ollama_running: false,
      installed: [],
      recommended: FALLBACK_RECOMMENDED,
      needs_install: true
    };
  }
}

export async function installModel(modelId, onProgress) {
  const res = await fetch(`${API_BASE}/api/models/pull`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: modelId })
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || `Failed to start model install (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split('\n\n');
    buffer = events.pop() || '';

    for (const event of events) {
      const line = event.trim();
      if (!line.startsWith('data:')) continue;
      const jsonStr = line.slice(5).trim();
      if (!jsonStr) continue;

      const data = JSON.parse(jsonStr);
      if (data.error) {
        throw new Error(data.error);
      }

      const percent =
        data.total && data.completed != null
          ? Math.round((data.completed / data.total) * 100)
          : null;

      if (onProgress) {
        onProgress({
          status: data.status || 'Downloading...',
          percent
        });
      }
    }
  }
}