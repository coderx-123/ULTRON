import { useRef } from 'react';
import CipherReveal from './CipherReveal';
import SpecularButton from './SpecularButton';
import LoginPage from './LoginPage';
import './LandingPage.css';

export default function LandingPage({ onLoginSuccess }) {
  const loginRef = useRef(null);

  const handleGetStarted = () => {
    loginRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="ultron-entry-scroll">
      {/* SECTION 1: FULL-SCREEN LANDING HERO */}
      <section className="ultron-landing">
        <div className="ultron-landing-content">
          <p className="ultron-landing-kicker">Offline AI Operating System</p>

          <CipherReveal text="ULTRON" speed={45} className="ultron-cipher-title" />

          <p className="ultron-landing-sub">
            Private. Local. Zero cloud. Built for Windows.
          </p>

          <div className="ultron-landing-cta">
            <SpecularButton
              size="lg"
              radius={18}
              tint="#1e83be"
              tintOpacity={0.1}
              textColor="#f5f5f5"
              lineColor="#38bdf8"
              baseColor="#27272a"
              intensity={1}
              idleIntensity={0.4}
              shineSize={10}
              shineFade={34}
              thickness={1.4}
              glow={1}
              followMouse
              proximity={260}
              autoAnimate
              speed={0.35}
              onClick={handleGetStarted}
            >
              Get Started
            </SpecularButton>
          </div>
        </div>
      </section>

      {/* SECTION 2: LOGIN PAGE (scrolled into view smoothly) */}
      <section ref={loginRef} className="ultron-login-section">
        <LoginPage onLoginSuccess={onLoginSuccess} />
      </section>
    </div>
  );
}