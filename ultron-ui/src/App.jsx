import RotatingText from './RotatingText';
import { useState, useRef, useEffect } from 'react';
import LineSpiral from './LineSpiral';
import OptionWheel from './OptionWheel';
import LatticeLoader from './LatticeLoader';
import Folder from './Folder';
import './App.css';
import LandingPage from './LandingPage';
import { checkLocalModels, installModel } from './services/modelFinder';
import { loadChats, saveChats } from './services/chatStore';
import { sendAIMessage } from './services/aiClient';
import { extractPdfText, annotatePdf } from './services/pdfTools';

const MAIN_MENU = ['chats', 'new chat', 'activity', 'Reset'];

const createNewChat = (index) => ({
  id: Date.now() + Math.random(),
  title: `Chat ${index}`,
  messages: [],
  createdAt: new Date().toLocaleTimeString()
});

export default function App() {
  // Auth state
  const [token, setToken] = useState(() => localStorage.getItem('ultron_token') || '');
  const [username, setUsername] = useState(() => localStorage.getItem('ultron_user') || '');

  const [view, setView] = useState('chat'); // 'chat' | 'chats' | 'activity'
  const [chats, setChats] = useState(() => [createNewChat(1)]);
  const [chatsLoaded, setChatsLoaded] = useState(false);
  const [activeChatId, setActiveChatId] = useState(() => chats[0]?.id);
  const [prompt, setPrompt] = useState('');
  const [model, setModel] = useState('qwen3:latest');
  const [loading, setLoading] = useState(false);
  const [activityLog, setActivityLog] = useState([
    { time: new Date().toLocaleTimeString(), text: 'Ultron UI initialized.' }
  ]);

  // Settings / Gemini API Key state (Feature 3)
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [geminiApiKey, setGeminiApiKey] = useState(() => localStorage.getItem('ultron_gemini_key') || '');
  const [aiMode, setAiMode] = useState(() => localStorage.getItem('ultron_ai_mode') || 'auto'); // 'auto' | 'local' | 'gemini'

  // Model Finder & Installer state
  const [installedModels, setInstalledModels] = useState([]);
  const [recommendedModels, setRecommendedModels] = useState([]);
  const [systemRam, setSystemRam] = useState(null);
  const [ollamaRunning, setOllamaRunning] = useState(true);
  const [showModelModal, setShowModelModal] = useState(false);
  const [installingModel, setInstallingModel] = useState(null); // { id, status, percent }
  const [modelError, setModelError] = useState('');

  // Attachment menu state & refs (Camera, Photos, PDF)
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [selectedImage, setSelectedImage] = useState(null); // { name, dataUrl }
  const [selectedPdf, setSelectedPdf] = useState(null); // File object
  const cameraInputRef = useRef(null);
  const photoInputRef = useRef(null);
  const pdfInputRef = useRef(null);

  const ignoreInitialWheel = useRef(true);
  const activeChat = chats.find((c) => c.id === activeChatId) || chats[0];

  const logActivity = (text) => {
    setActivityLog((prev) => [
      { time: new Date().toLocaleTimeString(), text },
      ...prev.slice(0, 49)
    ]);
  };

  // Feature 1: Load persisted chat history on startup
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const stored = await loadChats();
        if (mounted && Array.isArray(stored) && stored.length > 0) {
          setChats(stored);
          setActiveChatId(stored[0].id);
          logActivity(`Loaded ${stored.length} saved chat(s) from local storage.`);
        }
      } catch (err) {
        logActivity(`Could not load chat history: ${err.message}`);
      } finally {
        if (mounted) setChatsLoaded(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Feature 1: Persist chat history whenever chats change
  useEffect(() => {
    if (!chatsLoaded) return;
    saveChats(chats).catch(() => {});
  }, [chats, chatsLoaded]);

  // Save Gemini API key & routing mode
  const handleSaveSettings = (e) => {
    e.preventDefault();
    localStorage.setItem('ultron_gemini_key', geminiApiKey.trim());
    localStorage.setItem('ultron_ai_mode', aiMode);
    setShowSettingsModal(false);
    logActivity(`AI settings saved (mode: ${aiMode}).`);
  };

  // Scan local models whenever the user logs in
  const refreshModels = async (autoOpenIfEmpty = false) => {
    setModelError('');
    const data = await checkLocalModels();
    setSystemRam(data.ram_gb);
    setOllamaRunning(data.ollama_running);
    setInstalledModels(data.installed || []);
    setRecommendedModels(data.recommended || []);

    if (data.installed && data.installed.length > 0) {
      setModel((prev) =>
        data.installed.some((m) => m.name === prev) ? prev : data.installed[0].name
      );
      logActivity(`Detected ${data.installed.length} local model(s).`);
    } else if (autoOpenIfEmpty && aiMode !== 'gemini') {
      setShowModelModal(true);
      logActivity('No local models found — opened Model Finder.');
    }
  };

  useEffect(() => {
    if (token) {
      refreshModels(true);
    }
  }, [token]);

  const handleInstallModel = async (modelId) => {
    if (installingModel) return;
    setModelError('');
    setInstallingModel({ id: modelId, status: 'Starting download...', percent: 0 });
    logActivity(`Installing model: ${modelId}`);

    try {
      await installModel(modelId, ({ status, percent }) => {
        setInstallingModel({
          id: modelId,
          status,
          percent: percent ?? null
        });
      });
      logActivity(`Installed ${modelId} successfully.`);
      setInstallingModel(null);
      await refreshModels(false);
      setModel(modelId);
      setShowModelModal(false);
    } catch (err) {
      const msg = err.message || 'Model install failed.';
      setModelError(msg);
      logActivity(`Install failed (${modelId}): ${msg}`);
      setInstallingModel(null);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('http://localhost:5000/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
    } catch {}
    localStorage.removeItem('ultron_token');
    localStorage.removeItem('ultron_user');
    setToken('');
    setUsername('');
  };

  const handleNewChat = () => {
    const newChat = createNewChat(chats.length + 1);
    setChats((prev) => [newChat, ...prev]);
    setActiveChatId(newChat.id);
    setView('chat');
    setPrompt('');
    setSelectedImage(null);
    setSelectedPdf(null);
    logActivity(`Opened new chat: ${newChat.title}`);
  };

  const handleCloseChat = (idToClose, e) => {
    e.stopPropagation();
    setChats((prev) => {
      const remaining = prev.filter((c) => c.id !== idToClose);
      if (remaining.length === 0) {
        const fresh = createNewChat(1);
        setActiveChatId(fresh.id);
        return [fresh];
      }
      if (activeChatId === idToClose) {
        setActiveChatId(remaining[0].id);
      }
      return remaining;
    });
    logActivity('Closed a chat tab.');
  };

  const handleWheelChange = (index, item) => {
    if (ignoreInitialWheel.current) {
      ignoreInitialWheel.current = false;
      return;
    }

    if (item === 'chats') {
      setView('chats');
      logActivity('Opened previous chats folder stack.');
    } else if (item === 'new chat') {
      handleNewChat();
    } else if (item === 'activity') {
      setView('activity');
      logActivity('Checked Ultron activity log.');
    } else if (item === 'Reset') {
      setChats((prev) =>
        prev.map((c) => (c.id === activeChat.id ? { ...c, messages: [] } : c))
      );
      setPrompt('');
      setSelectedImage(null);
      setSelectedPdf(null);
      setView('chat');
      logActivity(`Cleared messages in ${activeChat.title}.`);
    }
  };

  // Read image file to base64 data URL
  const handleImageSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setSelectedImage({ name: file.name, dataUrl: reader.result });
      setSelectedPdf(null);
      logActivity(`Attached image: ${file.name}`);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Attach PDF and ask user what changes to make
  const handlePdfSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedPdf(file);
    setSelectedImage(null);
    setView('chat');
    setChats((prev) =>
      prev.map((c) =>
        c.id === activeChat.id
          ? {
              ...c,
              messages: [
                ...c.messages,
                {
                  role: 'ultron',
                  text: `Attached "${file.name}". Ask a question about it or describe what text/note to add.`
                }
              ]
            }
          : c
      )
    );
    logActivity(`Attached PDF: ${file.name}`);
    e.target.value = '';
  };

  const sendPrompt = async () => {
    const text = prompt.trim();
    if ((!text && !selectedImage) || loading) return;

    setView('chat');
    setPrompt('');
    setShowAttachMenu(false);
    setLoading(true);

    // 1. PDF FLOW (Feature 2: On-device fallback + Desktop Flask edit)
    if (selectedPdf) {
      const pdfFile = selectedPdf;
      setSelectedPdf(null);

      setChats((prev) =>
        prev.map((c) => {
          if (c.id !== activeChat.id) return c;
          const isFirst = c.messages.length === 0;
          return {
            ...c,
            title: isFirst ? text.slice(0, 22) : c.title,
            messages: [...c.messages, { role: 'user', text: `[PDF: ${pdfFile.name}] ${text}` }]
          };
        })
      );

      logActivity(`Processing PDF "${pdfFile.name}"`);

      try {
        // Try desktop Flask /edit-pdf first when not forced to Gemini mode
        if (aiMode !== 'gemini') {
          const formData = new FormData();
          formData.append('file', pdfFile);
          formData.append('instructions', text);
          formData.append('model', model);

          const res = await fetch('http://localhost:5000/edit-pdf', {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
            body: formData
          });

          if (res.status === 401) {
            handleLogout();
            return;
          }

          if (res.ok) {
            const blob = await res.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `edited_${pdfFile.name}`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.URL.revokeObjectURL(url);

            const successMsg = `Done! I edited "${pdfFile.name}" and started downloading "edited_${pdfFile.name}".`;
            setChats((prev) =>
              prev.map((c) =>
                c.id === activeChat.id
                  ? { ...c, messages: [...c.messages, { role: 'ultron', text: successMsg }] }
                  : c
              )
            );
            logActivity(successMsg);
            return;
          }
        }
      } catch {
        // Backend unreachable (Android standalone) — fall through to on-device PDF tools
      }

      // On-device PDF extraction & Q&A / annotation
      try {
        const lower = text.toLowerCase();
        if (lower.startsWith('annotate:') || lower.startsWith('add note:')) {
          const noteText = text.replace(/^(annotate:|add note:)/i, '').trim();
          const editedBytes = await annotatePdf(pdfFile, noteText);
          const blob = new Blob([editedBytes], { type: 'application/pdf' });
          const url = window.URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `annotated_${pdfFile.name}`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          window.URL.revokeObjectURL(url);

          const msg = `Added on-device note to "${pdfFile.name}" and saved as "annotated_${pdfFile.name}".`;
          setChats((prev) =>
            prev.map((c) =>
              c.id === activeChat.id
                ? { ...c, messages: [...c.messages, { role: 'ultron', text: msg }] }
                : c
            )
          );
          logActivity(msg);
        } else {
          const extracted = await extractPdfText(pdfFile);
          const aiReply = await sendAIMessage({
            prompt: `Document "${pdfFile.name}":\n${extracted.slice(0, 12000)}\n\nUser request: ${text}`,
            model,
            token,
            apiKey: geminiApiKey,
            mode: aiMode
          });
          setChats((prev) =>
            prev.map((c) =>
              c.id === activeChat.id
                ? { ...c, messages: [...c.messages, { role: 'ultron', text: aiReply.text }] }
                : c
            )
          );
          logActivity(`On-device PDF Q&A answered (${aiReply.provider}).`);
        }
      } catch (err) {
        const msg = `PDF error: ${err.message}`;
        setChats((prev) =>
          prev.map((c) =>
            c.id === activeChat.id
              ? { ...c, messages: [...c.messages, { role: 'ultron', text: msg }] }
              : c
          )
        );
        logActivity(msg);
      } finally {
        setLoading(false);
      }
      return;
    }

    // 2. NORMAL CHAT & VISION FLOW (Feature 3: aiClient router)
    const imgToSend = selectedImage;
    setSelectedImage(null);
    logActivity(
      imgToSend
        ? `Image + prompt sent: "${(text || 'Describe this image').slice(0, 40)}"`
        : `Prompt sent (${aiMode}): "${text.slice(0, 40)}"`
    );

    const displayText = imgToSend
      ? `[Image: ${imgToSend.name}] ${text || 'Describe this image.'}`
      : text;

    setChats((prev) =>
      prev.map((c) => {
        if (c.id !== activeChat.id) return c;
        const isFirst = c.messages.length === 0;
        return {
          ...c,
          title: isFirst ? displayText.slice(0, 22) : c.title,
          messages: [...c.messages, { role: 'user', text: displayText }]
        };
      })
    );

    try {
      const result = await sendAIMessage({
        prompt: text || 'Describe this image in detail.',
        image: imgToSend ? imgToSend.dataUrl : undefined,
        model,
        token,
        apiKey: geminiApiKey,
        mode: aiMode
      });

      setChats((prev) =>
        prev.map((c) =>
          c.id === activeChat.id
            ? { ...c, messages: [...c.messages, { role: 'ultron', text: result.text }] }
            : c
        )
      );
      logActivity(`Ultron replied via ${result.provider || model}.`);
    } catch (err) {
      const msg = err.message || 'Could not get a response. Check Ollama or add a Gemini API key in Settings.';
      setChats((prev) =>
        prev.map((c) =>
          c.id === activeChat.id
            ? { ...c, messages: [...c.messages, { role: 'ultron', text: msg }] }
            : c
        )
      );
      logActivity(`Chat error: ${msg}`);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendPrompt();
    }
  };

  if (!token) {
    return (
      <LandingPage
        onLoginSuccess={(newToken, newUser) => {
          setToken(newToken);
          setUsername(newUser);
          logActivity(`Logged in as ${newUser}`);
        }}
      />
    );
  }

  return (
    <div className="ultron-app">
      {/* FIXED Background */}
      <div className="ultron-bg">
        <LineSpiral
          colors={['#f2f5ff', '#7fb2ff', '#2f6bff']}
          lines={5}
          layers={3}
          twist={1}
          speed={0.5}
          spin={0.12}
          streaks={0.5}
          glow={0.5}
          opacity={0.75}
          mouseInteraction={false}
          clickBurst={false}
        />
      </div>

      {/* Top-right user badge, Settings, Models & logout */}
      <div
        style={{
          position: 'fixed',
          top: 18,
          right: 24,
          zIndex: 50,
          display: 'flex',
          alignItems: 'center',
          gap: '10px'
        }}
      >
        <button
          type="button"
          onClick={() => setShowSettingsModal(true)}
          style={{
            padding: '6px 12px',
            borderRadius: '8px',
            border: '1px solid #3f3f46',
            background: '#09090b',
            color: '#e4e4e7',
            fontSize: '12px',
            cursor: 'pointer'
          }}
        >
          Settings
        </button>
        <button
          type="button"
          onClick={() => {
            refreshModels(false);
            setShowModelModal(true);
          }}
          style={{
            padding: '6px 12px',
            borderRadius: '8px',
            border: '1px solid #2f6bff',
            background: '#0b1224',
            color: '#93c5fd',
            fontSize: '12px',
            cursor: 'pointer'
          }}
        >
          Models ({installedModels.length})
        </button>
        <span style={{ color: '#a1a1aa', fontSize: '13px' }}>{username}</span>
        <button
          type="button"
          onClick={handleLogout}
          style={{
            padding: '6px 12px',
            borderRadius: '8px',
            border: '1px solid #3f3f46',
            background: '#09090b',
            color: '#fff',
            fontSize: '12px',
            cursor: 'pointer'
          }}
        >
          Logout
        </button>
      </div>

      {/* SETTINGS MODAL (Feature 3: Gemini API Key & AI Router Mode) */}
      {showSettingsModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 100,
            background: 'rgba(0, 0, 0, 0.72)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px'
          }}
        >
          <form
            onSubmit={handleSaveSettings}
            style={{
              width: '100%',
              maxWidth: '460px',
              background: '#0f1117',
              border: '1px solid #27272a',
              borderRadius: '16px',
              padding: '22px',
              color: '#f4f4f5',
              boxShadow: '0 20px 60px rgba(0,0,0,0.6)'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '18px' }}>AI Settings</h3>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#a1a1aa',
                  fontSize: '20px',
                  cursor: 'pointer'
                }}
              >
                ×
              </button>
            </div>

            <div style={{ marginTop: '16px' }}>
              <label style={{ display: 'block', fontSize: '13px', color: '#a1a1aa', marginBottom: '6px' }}>
                AI Provider Mode
              </label>
              <select
                value={aiMode}
                onChange={(e) => setAiMode(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px',
                  borderRadius: '8px',
                  border: '1px solid #3f3f46',
                  background: '#18181b',
                  color: '#fff'
                }}
              >
                <option value="auto">Auto (Local Ollama on PC, Gemini on Android)</option>
                <option value="local">Local Ollama Only (localhost:5000)</option>
                <option value="gemini">Gemini API Only</option>
              </select>
            </div>

            <div style={{ marginTop: '14px' }}>
              <label style={{ display: 'block', fontSize: '13px', color: '#a1a1aa', marginBottom: '6px' }}>
                Gemini API Key (stored locally on this device)
              </label>
              <input
                type="password"
                placeholder="AIza..."
                value={geminiApiKey}
                onChange={(e) => setGeminiApiKey(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px',
                  borderRadius: '8px',
                  border: '1px solid #3f3f46',
                  background: '#18181b',
                  color: '#fff',
                  boxSizing: 'border-box'
                }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px' }}>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                style={{
                  padding: '8px 14px',
                  borderRadius: '8px',
                  border: '1px solid #3f3f46',
                  background: 'transparent',
                  color: '#e4e4e7',
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                style={{
                  padding: '8px 14px',
                  borderRadius: '8px',
                  border: 'none',
                  background: '#2f6bff',
                  color: '#fff',
                  cursor: 'pointer'
                }}
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODEL FINDER / INSTALLER MODAL */}
      {showModelModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 100,
            background: 'rgba(0, 0, 0, 0.72)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px'
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '560px',
              maxHeight: '85vh',
              overflowY: 'auto',
              background: '#0f1117',
              border: '1px solid #27272a',
              borderRadius: '16px',
              padding: '22px',
              color: '#f4f4f5',
              boxShadow: '0 20px 60px rgba(0,0,0,0.6)'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '18px' }}>Local Model Finder</h3>
              <button
                type="button"
                onClick={() => setShowModelModal(false)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#a1a1aa',
                  fontSize: '20px',
                  cursor: 'pointer'
                }}
              >
                ×
              </button>
            </div>

            <p style={{ color: '#a1a1aa', fontSize: '13px', margin: '8px 0 16px' }}>
              {systemRam ? `Detected RAM: ${systemRam} GB • ` : ''}
              {ollamaRunning
                ? `${installedModels.length} local model(s) installed`
                : 'Ollama not detected running locally — showing recommended Ollama & Hugging Face models'}
            </p>

            {modelError && (
              <div
                style={{
                  background: '#2b1215',
                  border: '1px solid #7f1d1d',
                  color: '#fca5a5',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  fontSize: '13px',
                  marginBottom: '14px'
                }}
              >
                {modelError}
              </div>
            )}

            {installingModel && (
              <div
                style={{
                  background: '#111827',
                  border: '1px solid #2f6bff',
                  borderRadius: '10px',
                  padding: '12px',
                  marginBottom: '14px'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
                  <span>Installing {installingModel.id}</span>
                  <span>{installingModel.percent !== null ? `${installingModel.percent}%` : '...'}</span>
                </div>
                <div style={{ color: '#93c5fd', fontSize: '12px', marginTop: '4px' }}>
                  {installingModel.status}
                </div>
                <div
                  style={{
                    height: '6px',
                    background: '#1f2937',
                    borderRadius: '999px',
                    overflow: 'hidden',
                    marginTop: '8px'
                  }}
                >
                  <div
                    style={{
                      height: '100%',
                      width: `${installingModel.percent ?? 30}%`,
                      background: '#2f6bff',
                      transition: 'width 0.25s ease'
                    }}
                  />
                </div>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {recommendedModels.map((m) => {
                const alreadyInstalled = installedModels.some((im) => im.name === m.id);
                return (
                  <div
                    key={m.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '12px',
                      padding: '12px',
                      borderRadius: '10px',
                      background: '#18181b',
                      border: '1px solid #27272a'
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '14px', fontWeight: 600 }}>
                        {m.name}{' '}
                        <span
                          style={{
                            fontSize: '11px',
                            padding: '2px 6px',
                            borderRadius: '999px',
                            marginLeft: '6px',
                            background: m.source === 'huggingface' ? '#3b2f0b' : '#0f2544',
                            color: m.source === 'huggingface' ? '#fcd34d' : '#93c5fd'
                          }}
                        >
                          {m.source === 'huggingface' ? 'Hugging Face' : 'Ollama'}
                        </span>
                      </div>
                      <div style={{ fontSize: '12px', color: '#a1a1aa', marginTop: '3px' }}>
                        {m.size} • {m.desc}
                      </div>
                    </div>

                    {alreadyInstalled ? (
                      <button
                        type="button"
                        onClick={() => {
                          setModel(m.id);
                          setShowModelModal(false);
                        }}
                        style={{
                          padding: '7px 12px',
                          borderRadius: '8px',
                          border: '1px solid #16a34a',
                          background: '#052e16',
                          color: '#86efac',
                          fontSize: '12px',
                          cursor: 'pointer',
                          whiteSpace: 'nowrap'
                        }}
                      >
                        Use
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!!installingModel}
                        onClick={() => handleInstallModel(m.id)}
                        style={{
                          padding: '7px 12px',
                          borderRadius: '8px',
                          border: 'none',
                          background: installingModel ? '#3f3f46' : '#2f6bff',
                          color: '#fff',
                          fontSize: '12px',
                          cursor: installingModel ? 'not-allowed' : 'pointer',
                          whiteSpace: 'nowrap'
                        }}
                      >
                        Install
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Scrollable Foreground */}
      <div className="ultron-foreground">
        <div className="ultron-status">
          <LatticeLoader
            label={loading ? 'Ultron thinking' : 'Ultron ready'}
            doneLabel="Ultron ready"
            status={loading ? 'working' : 'done'}
            showTimer={loading}
          />
        </div>

        {/* Center ULTRON title */}
        {view === 'chat' && (
          <div className="ultron-hero-header">
            <span className="ultron-hero-word">ULTRON</span>
            <RotatingText
              texts={['coding', 'debugging', 'thinking', 'offline AI', 'building']}
              effect="slide"
              direction="up"
              highlight={true}
              highlightColor="#1e83be"
              staggerFrom="last"
              staggerDuration={0.025}
              splitLevelClassName="ultron-rotate-split"
              rotationInterval={2200}
              mainClassName="ultron-rotate-pill"
            />
          </div>
        )}

        {/* CHAT VIEW */}
        {view === 'chat' && (
          <div className="ultron-chat-log">
            {activeChat?.messages.map((m, i) => (
              <div key={i} className={`ultron-msg ultron-msg--${m.role}`}>
                {m.text}
              </div>
            ))}
          </div>
        )}

        {/* PREVIOUS CHATS: FOLDER ANIMATION */}
        {view === 'chats' && (
          <div className="ultron-chats-overlay">
            <div className="ultron-chats-topbar">
              <div className="ultron-tabs-bar">
                {chats.map((chat) => (
                  <div
                    key={chat.id}
                    className={`ultron-tab${chat.id === activeChat?.id ? ' ultron-tab--active' : ''}`}
                    onClick={() => {
                      setActiveChatId(chat.id);
                      setView('chat');
                    }}
                  >
                    <span className="ultron-tab-title">{chat.title}</span>
                    <button
                      type="button"
                      className="ultron-tab-close"
                      title="Close tab"
                      onClick={(e) => handleCloseChat(chat.id, e)}
                    >
                      ×
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="ultron-tab-add"
                  title="New chat tab"
                  onClick={handleNewChat}
                >
                  +
                </button>
              </div>

              <button
                type="button"
                className="ultron-overlay-close"
                onClick={() => setView('chat')}
              >
                ← Back to Chat
              </button>
            </div>

            <div className="ultron-folder-center">
              <Folder
                label="Chats"
                mode="flap"
                variant="glass"
                layout="spread"
                color="#3d8bff"
                paperColor="#18181b"
                theme="dark"
                size={1.35}
                defaultOpen={true}
                items={chats.slice(0, 6).map((chat) => ({
                  title: chat.title,
                  description:
                    chat.messages[0]?.text || 'Empty chat — click to open.'
                }))}
                onItemClick={(_, index) => {
                  const selected = chats[index];
                  if (selected) {
                    setActiveChatId(selected.id);
                    setView('chat');
                  }
                }}
                onItemDelete={(_, index) => {
                  const selected = chats[index];
                  if (selected) {
                    handleCloseChat(selected.id, { stopPropagation: () => {} });
                  }
                }}
              />
            </div>
          </div>
        )}

        {/* ULTRON ACTIVITY VIEW */}
        {view === 'activity' && (
          <div className="ultron-activity-panel">
            <h3>Ultron Activity Log</h3>
            <div className="ultron-activity-list">
              {activityLog.map((entry, i) => (
                <div key={i} className="ultron-activity-row">
                  <span className="ultron-activity-time">{entry.time}</span>
                  <span>{entry.text}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Bottom-Left OptionWheel */}
      <div className="ultron-wheel-corner">
        <OptionWheel
          items={MAIN_MENU}
          defaultSelected={1}
          textColor="#a6a6a6"
          activeColor="#ffffff"
          side="left"
          fontSize={1.7}
          spacing={1.35}
          curve={1}
          tilt={6}
          blur={2}
          fade={0.25}
          smoothing={200}
          inset={28}
          loop={false}
          draggable={true}
          onChange={handleWheelChange}
        />
      </div>

      {/* Floating Prompt Bar */}
      <div className="ultron-prompt-wrap">
        <div className="ultron-prompt-bar" style={{ overflow: 'visible' }}>
          {/* Attachment Preview Chip */}
          {(selectedImage || selectedPdf) && (
            <div className="attach-preview-bar">
              {selectedImage && (
                <div className="attach-preview-chip">
                  <img src={selectedImage.dataUrl} alt={selectedImage.name} />
                  <span>{selectedImage.name}</span>
                  <button type="button" onClick={() => setSelectedImage(null)}>×</button>
                </div>
              )}
              {selectedPdf && (
                <div className="attach-preview-chip">
                  <span>📄 {selectedPdf.name}</span>
                  <button type="button" onClick={() => setSelectedPdf(null)}>×</button>
                </div>
              )}
            </div>
          )}

          <input
            type="text"
            className="ultron-prompt-input"
            placeholder={
              selectedPdf
                ? 'Ask about this PDF, or type "annotate: your note"...'
                : 'Ask anything'
            }
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={handleKeyDown}
          />
          <div className="ultron-prompt-actions">
            <div className="ultron-prompt-left" style={{ position: 'relative' }}>
              <button
                type="button"
                className="ultron-icon-btn"
                title="Attach Camera, Photos, or PDF"
                onClick={() => setShowAttachMenu((prev) => !prev)}
              >
                +
              </button>

              {showAttachMenu && (
                <div className="attach-menu">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAttachMenu(false);
                      cameraInputRef.current?.click();
                    }}
                  >
                    📷 Camera
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAttachMenu(false);
                      photoInputRef.current?.click();
                    }}
                  >
                    🖼️ Photos
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAttachMenu(false);
                      pdfInputRef.current?.click();
                    }}
                  >
                    📄 PDF
                  </button>
                </div>
              )}

              {/* Hidden file inputs */}
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                style={{ display: 'none' }}
                onChange={handleImageSelect}
              />
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={handleImageSelect}
              />
              <input
                ref={pdfInputRef}
                type="file"
                accept="application/pdf"
                style={{ display: 'none' }}
                onChange={handlePdfSelect}
              />

              <select
                className="ultron-model-select"
                value={model}
                onChange={(e) => setModel(e.target.value)}
              >
                {installedModels.length > 0 ? (
                  installedModels.map((m) => (
                    <option key={m.name} value={m.name}>
                      {m.name}
                    </option>
                  ))
                ) : (
                  <option value="qwen3:latest">qwen3:latest</option>
                )}
              </select>
              <span className="ultron-tier-label">High</span>
            </div>
            <div className="ultron-prompt-right">
              <button type="button" className="ultron-mic-btn" title="Voice input">
                🎤
              </button>
              <button
                type="button"
                className="ultron-send-btn"
                onClick={sendPrompt}
                disabled={loading || (!prompt.trim() && !selectedImage)}
                title="Send"
              >
                ↑
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}