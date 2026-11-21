'use client';

import { motion, MotionConfig } from 'motion/react';

export function DashboardLoader() {
  return (
    <MotionConfig reducedMotion="user">
      <div
        className="min-h-screen flex items-center justify-center px-6"
        style={{ background: 'var(--portal-background)', color: 'var(--portal-text)' }}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="text-center"
        >
          <div
            className="relative w-18 h-18 rounded-full border flex items-center justify-center mx-auto shadow-lg"
            style={{
              borderColor: 'var(--portal-border)',
              background: 'var(--portal-surface)',
            }}
          >
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ duration: 1.1, repeat: Infinity, ease: 'linear' }}
              className="w-11 h-11 rounded-full border-2 border-t-transparent"
              style={{ borderColor: 'var(--portal-accent)', borderTopColor: 'transparent' }}
            />
          </div>

          <motion.p
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1, duration: 0.3 }}
            className="mt-6 text-[10px] tracking-[0.35em] uppercase font-bold"
            style={{ color: 'var(--portal-accent)' }}
          >
            Preparing your experience
          </motion.p>

          <motion.p
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 0.65, y: 0 }}
            transition={{ delay: 0.16, duration: 0.3 }}
            className="mt-2 text-[9px] tracking-[0.18em] uppercase"
            style={{ color: 'var(--portal-text)' }}
          >
            Restaurant workspace
          </motion.p>
        </motion.div>
      </div>
    </MotionConfig>
  );
}
