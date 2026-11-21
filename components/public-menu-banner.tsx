'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import type { MenuBannerConfig } from '@/lib/menu-banners';
import type { PublicMenuDesign } from '@/lib/public-menu-design';

interface PublicMenuBannerProps {
  config: MenuBannerConfig;
  design: PublicMenuDesign;
  onSelectCategory?: (categoryId: string) => void;
}

function getContrastText(hex: string) {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return '#FFFFFF';
  const r = parseInt(clean.substring(0, 2), 16);
  const g = parseInt(clean.substring(2, 4), 16);
  const b = parseInt(clean.substring(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.58 ? '#171A24' : '#FFFFFF';
}

const slideVariants = {
  enter: (dir: number) => ({
    x: dir > 0 ? '100%' : '-100%',
    opacity: 0.35,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (dir: number) => ({
    x: dir < 0 ? '100%' : '-100%',
    opacity: 0.25,
  }),
};

export function PublicMenuBanner({
  config,
  design,
  onSelectCategory,
}: PublicMenuBannerProps) {
  const activeSlides = config.slides.filter(
    (slide) => slide.isActive && (slide.title.trim() || slide.imageUrl)
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [isPaused, setIsPaused] = useState(false);
  const [brokenImageIds, setBrokenImageIds] = useState<Record<string, boolean>>({});

  const safeIndex = activeSlides.length > 0 ? currentIndex % activeSlides.length : 0;
  const intervalSeconds = Math.max(2, config.intervalSeconds || 5);

  useEffect(() => {
    if (!config.autoPlay || activeSlides.length <= 1 || isPaused) {
      return;
    }

    const timer = window.setInterval(() => {
      setDirection(1);
      setCurrentIndex((prev) => (prev + 1) % activeSlides.length);
    }, intervalSeconds * 1000);

    return () => window.clearInterval(timer);
  }, [config.autoPlay, intervalSeconds, activeSlides.length, isPaused]);

  if (!config.enabled || activeSlides.length === 0) {
    return null;
  }

  const activeSlide = activeSlides[safeIndex];
  const hasValidImage = Boolean(activeSlide.imageUrl && !brokenImageIds[activeSlide.id]);

  const heroContrast = getContrastText(design.hero_bg_color);
  const accentContrast =
    design.button_text_color || getContrastText(design.accent_color);
  const headingFont =
    design.font_pairing === 'serif-editorial'
      ? 'var(--font-display-serif), Georgia, serif'
      : 'var(--font-public-sans), system-ui, sans-serif';

  const containerRadius =
    design.card_corner_radius === 'soft'
      ? '18px'
      : design.card_corner_radius === 'pill'
      ? '36px'
      : '28px';

  const goTo = (nextIndex: number, dir?: number) => {
    if (activeSlides.length <= 1) return;
    const target =
      ((nextIndex % activeSlides.length) + activeSlides.length) % activeSlides.length;
    setDirection(dir ?? (target > safeIndex ? 1 : -1));
    setCurrentIndex(target);
  };

  const handleAction = () => {
    if (activeSlide.ctaCategoryId && onSelectCategory) {
      onSelectCategory(activeSlide.ctaCategoryId);
      return;
    }

    const menuEl = document.getElementById('menu-grid-anchor');
    menuEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <section
      aria-label="Featured Restaurant Offers"
      className="relative w-full select-none"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      <div
        className="group relative overflow-hidden border shadow-2xl"
        style={{
          borderRadius: containerRadius,
          borderColor: `${design.accent_color}45`,
          background: design.hero_bg_color,
          boxShadow: `0 28px 70px -22px ${design.accent_color}38`,
        }}
      >
        <div className="relative h-[240px] sm:h-[280px] md:h-[325px] w-full overflow-hidden">
          <AnimatePresence initial={false} custom={direction} mode="popLayout">
            <motion.div
              key={activeSlide.id}
              custom={direction}
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{
                x: { type: 'spring', stiffness: 260, damping: 30 },
                opacity: { duration: 0.28 },
              }}
              drag={activeSlides.length > 1 ? 'x' : false}
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.2}
              onDragStart={() => setIsPaused(true)}
              onDragEnd={(_, info) => {
                setIsPaused(false);
                if (info.offset.x < -45 || info.velocity.x < -280) {
                  goTo(safeIndex + 1, 1);
                } else if (info.offset.x > 45 || info.velocity.x > 280) {
                  goTo(safeIndex - 1, -1);
                }
              }}
              className="absolute inset-0 flex items-end sm:items-center cursor-grab active:cursor-grabbing touch-pan-y"
            >
              {hasValidImage ? (
                <>
                  <motion.img
                    key={`img-${activeSlide.id}`}
                    src={activeSlide.imageUrl!}
                    alt={activeSlide.title || 'Featured offer'}
                    referrerPolicy="no-referrer"
                    draggable={false}
                    initial={{ scale: 1.09 }}
                    animate={{ scale: 1 }}
                    transition={{ duration: intervalSeconds + 1.8, ease: 'easeOut' }}
                    onError={() =>
                      setBrokenImageIds((prev) => ({
                        ...prev,
                        [activeSlide.id]: true,
                      }))
                    }
                    className="absolute inset-0 h-full w-full object-cover will-change-transform"
                  />
                  <div
                    className="absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(96deg, rgba(10,12,20,0.92) 0%, rgba(10,12,20,0.65) 54%, rgba(10,12,20,0.18) 100%)',
                    }}
                  />
                  <div
                    className="absolute inset-0 sm:hidden"
                    style={{
                      background:
                        'linear-gradient(0deg, rgba(10,12,20,0.94) 0%, rgba(10,12,20,0.44) 62%, transparent 100%)',
                    }}
                  />
                </>
              ) : (
                <>
                  <div
                    className="absolute inset-0"
                    style={{
                      background: `radial-gradient(circle at 86% 24%, ${design.accent_color}48 0%, transparent 56%), radial-gradient(circle at 12% 88%, ${design.secondary_accent_color}34 0%, transparent 54%), ${design.hero_bg_color}`,
                    }}
                  />
                  {design.animation_intensity !== 'subtle' && (
                    <>
                      <motion.div
                        aria-hidden="true"
                        animate={{ rotate: 360 }}
                        transition={{ duration: 48, repeat: Infinity, ease: 'linear' }}
                        className="pointer-events-none absolute -right-14 -top-14 h-64 w-64 rounded-full border border-dashed opacity-20 will-change-transform"
                        style={{ borderColor: design.accent_color }}
                      />
                      <motion.div
                        aria-hidden="true"
                        animate={{ scale: [1, 1.09, 1], opacity: [0.16, 0.3, 0.16] }}
                        transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
                        className="pointer-events-none absolute right-14 bottom-4 h-36 w-36 rounded-full border opacity-20 will-change-transform"
                        style={{ borderColor: design.secondary_accent_color }}
                      />
                    </>
                  )}
                </>
              )}

              <div
                className="relative z-10 w-full px-5 pb-12 pt-5 sm:px-10 sm:py-8 md:px-14"
                style={{
                  color: hasValidImage ? '#FFFFFF' : heroContrast,
                }}
              >
                <div className="max-w-xl">
                  {activeSlide.badge.trim() && (
                    <motion.span
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.35, delay: 0.06 }}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.18em] whitespace-nowrap shadow-sm"
                      style={{
                        background: `linear-gradient(135deg, ${design.accent_color}, ${design.secondary_accent_color})`,
                        color: accentContrast,
                      }}
                    >
                      <Sparkles className="h-3 w-3 shrink-0" />
                      {activeSlide.badge}
                    </motion.span>
                  )}

                  <motion.h2
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4, delay: 0.12 }}
                    className={`mt-2.5 text-xl sm:text-3xl md:text-[38px] font-black leading-[1.06] tracking-tight line-clamp-2 ${
                      design.font_pairing === 'bold-display' ? 'uppercase' : ''
                    }`}
                    style={{
                      fontFamily: headingFont,
                      color: hasValidImage ? '#FFFFFF' : heroContrast,
                    }}
                  >
                    {activeSlide.title}
                  </motion.h2>

                  {activeSlide.subtitle.trim() && (
                    <motion.p
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.4, delay: 0.18 }}
                      className="mt-2 text-xs sm:text-sm leading-relaxed line-clamp-2 max-w-md"
                      style={{
                        color: hasValidImage
                          ? 'rgba(255,255,255,0.88)'
                          : heroContrast === '#FFFFFF'
                          ? 'rgba(255,255,255,0.82)'
                          : 'rgba(23,26,36,0.78)',
                      }}
                    >
                      {activeSlide.subtitle}
                    </motion.p>
                  )}

                  {activeSlide.ctaText.trim() && (
                    <motion.button
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.35, delay: 0.24 }}
                      whileHover={{ scale: 1.04 }}
                      whileTap={{ scale: 0.96 }}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleAction();
                      }}
                      className="mt-4 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-black tracking-wide whitespace-nowrap shadow-lg"
                      style={{
                        background: hasValidImage
                          ? '#FFFFFF'
                          : `linear-gradient(135deg, ${design.accent_color}, ${design.secondary_accent_color})`,
                        color: hasValidImage ? '#14161F' : accentContrast,
                        boxShadow: '0 12px 28px rgba(0,0,0,0.26)',
                      }}
                    >
                      <span>{activeSlide.ctaText}</span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                    </motion.button>
                  )}
                </div>
              </div>
            </motion.div>
          </AnimatePresence>

          {activeSlides.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Previous offer"
                onClick={() => goTo(safeIndex - 1, -1)}
                className="hidden sm:flex absolute left-3.5 top-1/2 -translate-y-1/2 z-20 h-10 w-10 items-center justify-center rounded-full border backdrop-blur-md transition duration-200 hover:scale-105 opacity-85 group-hover:opacity-100"
                style={{
                  background: 'rgba(12,16,26,0.58)',
                  borderColor: 'rgba(255,255,255,0.24)',
                  color: '#FFFFFF',
                }}
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <button
                type="button"
                aria-label="Next offer"
                onClick={() => goTo(safeIndex + 1, 1)}
                className="hidden sm:flex absolute right-3.5 top-1/2 -translate-y-1/2 z-20 h-10 w-10 items-center justify-center rounded-full border backdrop-blur-md transition duration-200 hover:scale-105 opacity-85 group-hover:opacity-100"
                style={{
                  background: 'rgba(12,16,26,0.58)',
                  borderColor: 'rgba(255,255,255,0.24)',
                  color: '#FFFFFF',
                }}
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </>
          )}

          {activeSlides.length > 1 && (
            <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 backdrop-blur-md">
              {activeSlides.map((slide, index) => {
                const isSelected = index === safeIndex;
                return (
                  <button
                    key={slide.id}
                    type="button"
                    aria-label={`View offer ${index + 1}`}
                    aria-current={isSelected ? 'true' : undefined}
                    onClick={() => goTo(index)}
                    className="relative flex h-2.5 items-center justify-center px-1"
                  >
                    <span
                      className="block h-2 w-2 rounded-full transition-opacity"
                      style={{
                        background: 'rgba(255,255,255,0.45)',
                        opacity: isSelected ? 0 : 1,
                      }}
                    />
                    {isSelected && (
                      <motion.span
                        layoutId="public-banner-dot"
                        transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                        className="absolute inset-0 rounded-full"
                        style={{
                          background: `linear-gradient(90deg, ${design.accent_color}, ${design.secondary_accent_color})`,
                        }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {config.autoPlay && activeSlides.length > 1 && !isPaused && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[3px] bg-black/25">
              <motion.div
                key={`progress-${activeSlide.id}-${safeIndex}`}
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: intervalSeconds, ease: 'linear' }}
                className="h-full w-full origin-left will-change-transform"
                style={{
                  background: `linear-gradient(90deg, ${design.accent_color}, ${design.secondary_accent_color})`,
                }}
              />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
