import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import en from '../locales/en.json';
import id from '../locales/id.json';

const translations = { en, id };

export const useLanguageStore = create(
  persist(
    (set, get) => ({
      language: 'id',
      
      setLanguage: (lang) => set({ language: lang }),
      
      toggleLanguage: () => set((state) => ({
        language: state.language === 'id' ? 'en' : 'id'
      })),
      
      t: (key) => {
        const lang = get().language;
        const keys = key.split('.');
        let value = translations[lang];
        
        for (const k of keys) {
          value = value?.[k];
        }
        
        return value || key;
      }
    }),
    {
      name: 'pkag-language'
    }
  )
);
