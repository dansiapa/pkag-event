import { useEffect, useRef } from 'react';

// Snowfall Animation
export function SnowfallAnimation() {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let animationId, snowflakes = [];
    const resize = () => { canvas.width = window.innerWidth; canvas.height = window.innerHeight; };
    resize(); window.addEventListener('resize', resize);
    for (let i = 0; i < 100; i++) {
      snowflakes.push({ x: Math.random() * canvas.width, y: Math.random() * canvas.height,
        radius: Math.random() * 3 + 1, speed: Math.random() * 1 + 0.5, wind: Math.random() * 0.5 - 0.25, opacity: Math.random() * 0.5 + 0.3 });
    }
    const animate = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      snowflakes.forEach(f => {
        ctx.beginPath(); ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${f.opacity})`; ctx.fill();
        f.y += f.speed; f.x += f.wind;
        if (f.y > canvas.height) { f.y = -5; f.x = Math.random() * canvas.width; }
        if (f.x > canvas.width) f.x = 0; if (f.x < 0) f.x = canvas.width;
      });
      animationId = requestAnimationFrame(animate);
    };
    animate();
    return () => { cancelAnimationFrame(animationId); window.removeEventListener('resize', resize); };
  }, []);
  return <canvas ref={canvasRef} className="fixed inset-0 pointer-events-none z-10" style={{ mixBlendMode: 'screen' }} />;
}

// Confetti Animation
export function ConfettiAnimation({ colors = ['#E31937', '#002B5C', '#FFD700', '#00A651', '#FF6B35'] }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let animationId, confetti = [];
    const resize = () => { canvas.width = window.innerWidth; canvas.height = window.innerHeight; };
    resize(); window.addEventListener('resize', resize);
    for (let i = 0; i < 80; i++) {
      confetti.push({ x: Math.random() * canvas.width, y: Math.random() * canvas.height - canvas.height,
        w: Math.random() * 10 + 5, h: Math.random() * 6 + 3, color: colors[Math.floor(Math.random() * colors.length)],
        speed: Math.random() * 2 + 1, angle: Math.random() * Math.PI * 2, spin: (Math.random() - 0.5) * 0.1, drift: (Math.random() - 0.5) * 0.5 });
    }
    const animate = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      confetti.forEach(c => {
        ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.angle);
        ctx.fillStyle = c.color; ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h); ctx.restore();
        c.y += c.speed; c.x += c.drift; c.angle += c.spin;
        if (c.y > canvas.height + 20) { c.y = -20; c.x = Math.random() * canvas.width; }
      });
      animationId = requestAnimationFrame(animate);
    };
    animate();
    return () => { cancelAnimationFrame(animationId); window.removeEventListener('resize', resize); };
  }, [colors]);
  return <canvas ref={canvasRef} className="fixed inset-0 pointer-events-none z-10" />;
}

// Fireworks Animation
export function FireworksAnimation({ colors = ['#ff0000', '#ffd700', '#00ff00', '#00ffff', '#ff00ff'] }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let animationId, particles = [], lastLaunch = 0;
    const resize = () => { canvas.width = window.innerWidth; canvas.height = window.innerHeight; };
    resize(); window.addEventListener('resize', resize);
    const launch = () => {
      const x = Math.random() * canvas.width * 0.8 + canvas.width * 0.1;
      const y = Math.random() * canvas.height * 0.5 + 50;
      const color = colors[Math.floor(Math.random() * colors.length)];
      for (let i = 0; i < 50; i++) {
        const angle = (Math.PI * 2 / 50) * i, speed = Math.random() * 3 + 2;
        particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 100, color, r: Math.random() * 2 + 1 });
      }
    };
    const animate = (t) => {
      ctx.fillStyle = 'rgba(0,0,0,0.1)'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      if (t - lastLaunch > 2000 + Math.random() * 2000) { launch(); lastLaunch = t; }
      particles = particles.filter(p => p.life > 0);
      particles.forEach(p => {
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.color + Math.floor(p.life * 2.55).toString(16).padStart(2, '0'); ctx.fill();
        p.x += p.vx; p.y += p.vy; p.vy += 0.05; p.life -= 1.5;
      });
      animationId = requestAnimationFrame(animate);
    };
    animate(0);
    return () => { cancelAnimationFrame(animationId); window.removeEventListener('resize', resize); };
  }, [colors]);
  return <canvas ref={canvasRef} className="fixed inset-0 pointer-events-none z-10" />;
}

