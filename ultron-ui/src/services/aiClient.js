const LOCAL_CHAT_URL = 'http://localhost:5000/chat';

export async function sendAIMessage({
  prompt,
  image,
  model = 'qwen3:latest',
  token = '',
  apiKey = '',
  mode = 'auto'
}) {
  const tryLocal = mode === 'local' || mode === 'auto';
  const tryGemini = (mode === 'gemini' || mode === 'auto') && apiKey?.trim();

  // 1. Try Local Ollama Backend
  if (tryLocal) {
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const body = { prompt, model };
      if (image) body.image = image;

      const res = await fetch(LOCAL_CHAT_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify(body)
      });

      if (res.ok) {
        const data = await res.json();
        return { text: data.response || '', provider: data.model || model };
      }

      if (mode === 'local') {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.response || `Local backend error (${res.status})`);
      }
    } catch (err) {
      if (mode === 'local' || !tryGemini) {
        throw new Error(
          err.message || 'Local backend unreachable. Start ultron_brain.pyw or add a Gemini API key in Settings.'
        );
      }
    }
  }

  // 2. Gemini API Fallback / Direct Mode
  if (tryGemini) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
      apiKey.trim()
    )}`;

    const parts = [{ text: prompt || 'Describe this image.' }];
    if (image) {
      const [meta, base64] = image.includes(',') ? image.split(',', 2) : ['data:image/jpeg;base64', image];
      const mimeMatch = meta.match(/data:(.*?);/);
      parts.push({
        inline_data: {
          mime_type: mimeMatch ? mimeMatch[1] : 'image/jpeg',
          data: base64
        }
      });
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts }] })
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData?.error?.message || `Gemini API error (${res.status})`);
    }

    const data = await res.json();
    const text =
      data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') ||
      'No response from Gemini.';
    return { text, provider: 'gemini-2.5-flash' };
  }

  throw new Error('No AI provider available. Start Ollama/ultron_brain.pyw or add a Gemini API key in Settings.');
}