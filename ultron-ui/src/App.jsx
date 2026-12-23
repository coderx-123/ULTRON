import RotatingText from './RotatingText';
import { useState, useRef } from 'react';
import LineSpiral from './LineSpiral';
import OptionWheel from './OptionWheel';
import LatticeLoader from './LatticeLoader';
import Folder from './Folder';
import LoginPage from './LoginPage';
import './App.css';
import LandingPage from './LandingPage';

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
  const [activeChatId, setActiveChatId] = useState(() => chats[0]?.id);
  const [prompt, setPrompt] = useState('');
  const [model, setModel] = useState('qwen3:latest');
  const [loading, setLoading] = useState(false);
  const [activityLog, setActivityLog] = useState([
    { time: new Date().toLocaleTimeString(), text: 'Ultron UI initialized.' }
  ]);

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
                  text: `Attached "${file.name}". What changes would you like me to make to this PDF?`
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

    // 1. PDF EDIT FLOW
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

      logActivity(`Editing PDF "${pdfFile.name}" using ${model}`);

      try {
        const formData = new FormData();
        formData.append('file', pdfFile);
        formData.append('instructions', text);
        formData.append('model', model);

        const res = await fetch('http://localhost:5000/edit-pdf', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`
          },
          body: formData
        });

        if (res.status === 401) {
          handleLogout();
          return;
        }

        if (!res.ok) {
          const errData = await res.json();
          const errMsg = errData.error || 'Could not edit PDF.';
          setChats((prev) =>
            prev.map((c) =>
              c.id === activeChat.id
                ? { ...c, messages: [...c.messages, { role: 'ultron', text: errMsg }] }
                : c
            )
          );
          logActivity(`PDF edit failed: ${errMsg}`);
          return;
        }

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
      } catch (err) {
        const msg = `Cannot reach Ultron backend at localhost:5000 (${err.message}).`;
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

    // 2. NORMAL CHAT & VISION FLOW
    const imgToSend = selectedImage;
    setSelectedImage(null);
    logActivity(
      imgToSend
        ? `Image + prompt sent: "${(text || 'Describe this image').slice(0, 40)}"`
        : `Prompt sent to ${model}: "${text.slice(0, 40)}"`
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
      const res = await fetch('http://localhost:5000/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          model,
          prompt: text || 'Describe this image in detail.',
          image: imgToSend ? imgToSend.dataUrl : undefined
        })
      });

      if (res.status === 401) {
        handleLogout();
        return;
      }

      const data = await res.json();
      const reply =
        data.response ||
        (data.error ? `Backend error: ${data.error}` : 'Empty response from Ultron backend.');

      setChats((prev) =>
        prev.map((c) =>
          c.id === activeChat.id
            ? { ...c, messages: [...c.messages, { role: 'ultron', text: reply }] }
            : c
        )
      );
      logActivity(data.error ? `Error: ${data.error}` : `Ultron replied (${data.model || model}).`);
    } catch (err) {
      const msg = `Cannot reach Ultron backend at localhost:5000 (${err.message}). Make sure python ultron_brain.pyw is running.`;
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

      {/* Top-right user badge & logout */}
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
                ? 'Describe the changes to make to this PDF...'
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
                <option value="qwen3:latest">qwen3:latest</option>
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