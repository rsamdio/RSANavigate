import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Compass, Shield, ArrowLeft, Lock, EyeOff, Server, Mail } from 'lucide-react';
import { updatePageMetadata, resetToDefaultMetadata } from '../utils/seo';

export const PrivacyPolicyPage: React.FC = () => {
  useEffect(() => {
    updatePageMetadata({
      walkthroughTitle: 'Privacy Policy',
      description: 'Privacy Policy for NAVIGATE by Rotaract South Asia MDIO.'
    });
    return () => {
      resetToDefaultMetadata();
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 flex flex-col font-['Plus_Jakarta_Sans',sans-serif]">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-6 md:px-12 py-3.5 shadow-2xs">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5 sm:gap-3 group">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-[#0c3c60] to-[#1e4e79] p-0.5 shadow-md shadow-blue-900/15 group-hover:scale-105 transition-transform flex items-center justify-center text-white">
              <Compass className="w-5 h-5" />
            </div>
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-lg sm:text-xl text-[#0c3c60]">NAVIGATE</span>
              <img src="/rsamdio.webp" alt="RSA MDIO" className="h-5 sm:h-6 w-auto object-contain opacity-90" />
            </div>
          </Link>

          <Link
            to="/"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Guides</span>
          </Link>
        </div>
      </header>

      {/* Content Container */}
      <main className="flex-1 max-w-4xl mx-auto w-full px-4 sm:px-6 py-10 sm:py-14 space-y-8">
        <div className="space-y-3">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 border border-blue-200/70 text-[#0c3c60] text-xs font-bold font-mono">
            <Shield className="w-3.5 h-3.5" />
            <span>Official Policy Document</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">Privacy Policy</h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Last Updated: August 2026 | Rotaract South Asia Multi-District Information Organization (RSA MDIO)
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-10 shadow-2xs space-y-8 text-sm text-slate-700 leading-relaxed">
          {/* Section 1 */}
          <section className="space-y-3">
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#0c3c60]" />
              <span>1. Overview</span>
            </h2>
            <p>
              NAVIGATE (at <code className="bg-slate-100 px-1.5 py-0.5 rounded text-[#0c3c60] font-mono text-xs">navigate.rsamdio.org</code>) is a guide and walkthrough portal for Rotaract members, club leaders, and District Rotaract Representatives across South Asia.
            </p>
            <p>
              We take privacy seriously. When you browse the catalog or open a guide, content is served as static files from a CDN. We do not profile you for ads, harvest personal data from public viewing, or sell visitor data.
            </p>
          </section>

          {/* Section 2 */}
          <section className="space-y-3">
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <EyeOff className="w-4 h-4 text-[#0c3c60]" />
              <span>2. Guide authoring and privacy redaction</span>
            </h2>
            <p>
              Authorized RSA MDIO creators record walkthroughs of tools such as My Rotary or district portals with a browser extension.
            </p>
            <p>
              Creators can blur, hide, or rewrite sensitive fields before a guide is published, so passwords and private identifiers are not shown publicly.
            </p>
          </section>

          {/* Section 3 */}
          <section className="space-y-3">
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Server className="w-4 h-4 text-[#0c3c60]" />
              <span>3. Creator accounts</span>
            </h2>
            <p>
              For people who sign in to Creator Studio:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
              <li>Sign-in uses Firebase Google Sign-In.</li>
              <li>We store your name, email, profile photo, and role (Creator or Super Admin) so we can manage access and credit authors.</li>
              <li>We do not share creator account details with third parties for marketing.</li>
            </ul>
          </section>

          {/* Section 4 */}
          <section className="space-y-3">
            <h2 className="text-lg font-bold text-slate-900">4. Infrastructure and analytics</h2>
            <p>
              NAVIGATE uses these services:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
              <li><strong>Cloudflare R2</strong>: Serves published guide files.</li>
              <li><strong>Google Firebase</strong>: Creator authentication and access rules.</li>
              <li><strong>Google Analytics 4</strong>: Anonymous usage metrics (for example page views) so RSA MDIO can improve guides. We do not collect personal marketing profiles.</li>
            </ul>
          </section>

          {/* Section 5 */}
          <section className="space-y-3">
            <h2 className="text-lg font-bold text-slate-900">5. Cookies and local storage</h2>
            <p>
              NAVIGATE does not use advertising trackers. The browser may store simple preferences locally (such as search text or mute state). Google Analytics may use privacy-oriented cookies for aggregate site metrics.
            </p>
          </section>

          {/* Section 6 */}
          <section className="space-y-3 pt-4 border-t border-slate-100">
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#0c3c60]" />
              <span>6. Contact Us</span>
            </h2>
            <p>
              If you have any questions or feedback regarding this Privacy Policy or data privacy in NAVIGATE, please contact the Rotaract South Asia MDIO team:
            </p>
            <p className="font-semibold text-slate-800">
              Rotaract South Asia MDIO Secretariat<br />
              Website: <a href="https://rsamdio.org" target="_blank" rel="noreferrer" className="text-[#0c3c60] hover:underline">rsamdio.org</a><br />
              Email: <a href="mailto:contact@rsamdio.org" className="text-[#0c3c60] hover:underline">contact@rsamdio.org</a>
            </p>
          </section>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-8 px-4 sm:px-6 text-xs text-slate-600">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <p>© {new Date().getFullYear()} Rotaract South Asia MDIO. All rights reserved.</p>
          <div className="flex items-center gap-4 font-semibold">
            <Link to="/" className="hover:text-slate-900">Home</Link>
            <span>•</span>
            <Link to="/terms" className="hover:text-slate-900">Terms of Service</Link>
            <span>•</span>
            <a href="https://rsamdio.org" target="_blank" rel="noreferrer" className="hover:text-slate-900">About RSA MDIO</a>
          </div>
        </div>
      </footer>
    </div>
  );
};
