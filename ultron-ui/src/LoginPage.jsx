import { useState } from 'react';
import BounceCards from './BounceCards';
import TextLoop from './TextLoop';
import './LoginPage.css';

const makeCardSvg = (icon, title, line1, line2, bg, accent) => {
  const safeTitle = title.replace(/&/g, '&amp;');
  const safeLine1 = line1.replace(/&/g, '&amp;');
  const safeLine2 = line2.replace(/&/g, '&amp;');
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">
      <rect width="400" height="400" rx="28" fill="${bg}"/>
      <circle cx="200" cy="130" r="46" fill="${accent}" fill-opacity="0.16"/>
      <text x="200" y="148" font-size="50" text-anchor="middle">${icon}</text>
      <text x="200" y="232" font-family="system-ui, -apple-system, sans-serif" font-size="28" font-weight="700" text-anchor="middle" fill="#ffffff">${safeTitle}</text>
      <text x="200" y="274" font-family="system-ui, -apple-system, sans-serif" font-size="16" text-anchor="middle" fill="#a1a1aa">${safeLine1}</text>
      <text x="200" y="298" font-family="system-ui, -apple-system, sans-serif" font-size="16" text-anchor="middle" fill="#a1a1aa">${safeLine2}</text>
    </svg>
  `;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

const WHY_ULTRON_CARDS = [
  {
    src: makeCardSvg('🔒', '100% Offline', 'Zero cloud. Your data', 'never leaves your PC.', '#121216', '#1e83be'),
    alt: '100% Offline'
  },
  {
    src: makeCardSvg('⚡', 'OS Automation', 'Control apps, battery,', 'media & power modes.', '#111827', '#38bdf8'),
    alt: 'OS Automation'
  },
  {
    src: makeCardSvg('👁️', 'Vision & Voice', 'Local Whisper voice &', 'image understanding.', '#0f172a', '#60a5fa'),
    alt: 'Vision & Voice'
  },
  {
    src: makeCardSvg('💻', 'Code & Files', 'Review projects & edit', 'PDF/DOCX practicals.', '#10141f', '#2f6bff'),
    alt: 'Code & Files'
  }
];

export default function LoginPage({ onLoginSuccess }) {
  const [authMode, setAuthMode] = useState('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    // Temporary mock login for UI testing (no backend required)
    if (!username.trim() || !password.trim()) {
      setError('Please enter a username and password.');
      return;
    }

    if (rememberMe) {
      localStorage.setItem('ultron_token', 'test-token-123');
      localStorage.setItem('ultron_user', username.trim());
    }
    onLoginSuccess('test-token-123', username.trim());
  };

  return (
    <div className="login-split">
      {/* LEFT PANEL: Dark Ultron-themed Sign In Form */}
      <div className="login-left">
        <div className="login-form-wrap">
          <div className="login-logo">
            <span className="login-logo-mark">◆</span>
            <div>
              <div className="login-logo-text">ULTRON</div>
              <div className="login-logo-sub">Offline AI </div>
            </div>
          </div>

          <h1 className="login-heading">
            {authMode === 'login' ? 'Sign in' : 'Create account'}
          </h1>

          <form onSubmit={handleSubmit} className="login-form">
            <label>Username</label>
            <input
              type="text"
              placeholder="your_username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />

            <label>Password</label>
            <input
              type="password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />

            <div className="login-remember">
              <input
                type="checkbox"
                id="remember"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
              />
              <label htmlFor="remember">Remember me</label>
            </div>

            {error && <div className="login-error">{error}</div>}

            <button type="submit" className="login-submit">
              {authMode === 'login' ? 'Sign in' : 'Sign up'}
            </button>
          </form>

          <p className="login-switch">
            {authMode === 'login' ? "Don't have an account? " : 'Already have an account? '}
            <button
              type="button"
              onClick={() => {
                setAuthMode(authMode === 'login' ? 'register' : 'login');
                setError('');
              }}
            >
              {authMode === 'login' ? 'Sign up' : 'Sign in'}
            </button>
          </p>
        </div>
      </div>

      {/* RIGHT PANEL: Ultron Dark Showcase with TextLoop + BounceCards */}
      <div className="login-right">
        <div className="login-loop-wrap">
          <TextLoop
            text="WELCOME TO ULTRON"
            shape="wave"
            speed={75}
            separator="✦"
            curviness={22}
            fontSize={34}
            fontWeight={800}
            letterSpacing={3}
            ribbon
            ribbonColor="#1e83be"
            ribbonWidth={64}
            color="#ffffff"
            pauseOnHover
          />
        </div>

        <div className="login-hero-copy">
          <h2>Welcome to Ultron</h2>
          <p>
            Your private, offline AI assistant built for Windows. Automate system tasks,
            analyze images, transcribe voice, and review code—all locally on your PC.
          </p>
        </div>

        <div className="login-cards-wrap">
          <BounceCards
            images={WHY_ULTRON_CARDS}
            containerWidth={520}
            containerHeight={260}
            cardSize={175}
            spread={90}
            rotation={10}
            arc={12}
            pushDistance={140}
            hoverScale={1.08}
            bounciness={0.65}
            animationDelay={0.3}
            animationStagger={0.08}
            borderWidth={3}
            borderColor="#27272a"
            radius={22}
            shadow
            enableHover
          />
        </div>
      </div>
    </div>
  );
}