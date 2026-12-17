import { useEffect } from 'react';
import { Chapters } from '../ui/Chapters';
import { Dock } from '../ui/Dock';

export function Home() {
  useEffect(() => {
    window.scrollTo(0, 0);
    // Re-measure the chapter positions now that this page's sections exist.
    window.dispatchEvent(new Event('resize'));
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && e.target.classList.add('in')),
      { threshold: 0.08, rootMargin: '0px 0px -4% 0px' },
    );
    document.querySelectorAll('.reveal').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <>
      <main>
        <Chapters />
      </main>
      <Dock />
    </>
  );
}
