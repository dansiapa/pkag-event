import { Link } from 'react-router-dom';
import { CalendarIcon, MapPinIcon, UsersIcon } from './icons';
import { useLanguageStore } from '../hooks/useLanguage';
import { getImageUrl } from '../utils/imageUrl';

export function EventCard({ event }) {
  const { language } = useLanguageStore();
  
  const formatDate = (date) => {
    return new Date(date).toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  };

  // Use correct field names from backend
  const name = language === 'id' ? event.name_id : event.name_en;
  const spotsLeft = event.available_tickets;
  // Admin bisa mengizinkan pendaftaran melebihi kapasitas.
  const isFull = spotsLeft <= 0 && Number(event.allow_over_capacity) !== 1;
  const isAlmostFull = spotsLeft > 0 && spotsLeft <= 10;
  const posterUrl = getImageUrl(event.poster_path);

  return (
    <Link to={`/events/${event.slug}`} className="block group">
      <div className="bg-white rounded-lg overflow-hidden shadow-[0_1px_3px_rgba(0,43,92,0.08),0_4px_12px_rgba(0,43,92,0.05)] transition-all duration-300 hover:shadow-[0_4px_12px_rgba(0,43,92,0.12),0_8px_24px_rgba(0,43,92,0.08)] hover:-translate-y-1">
        <div className="aspect-[16/10] bg-gray-100 relative overflow-hidden">
          {posterUrl ? (
            <img 
              src={posterUrl} 
              alt={name} 
              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105" 
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#002B5C] to-[#003d7a]">
              <CalendarIcon className="w-12 h-12 text-white/50" />
            </div>
          )}
          {isFull && (
            <span className="absolute top-3 right-3 px-3 py-1 bg-[#E31937] text-white text-xs font-semibold rounded-full">
              Penuh
            </span>
          )}
          {isAlmostFull && !isFull && (
            <span className="absolute top-3 right-3 px-3 py-1 bg-amber-500 text-white text-xs font-semibold rounded-full">
              Hampir Penuh
            </span>
          )}
        </div>
        <div className="p-5">
          <h3 className="font-bold text-[#002B5C] text-lg mb-3 line-clamp-2 group-hover:text-[#E31937] transition-colors">
            {name}
          </h3>
          <div className="space-y-2 text-sm text-gray-500">
            <div className="flex items-center gap-2">
              <CalendarIcon className="w-4 h-4 text-[#002B5C]" />
              <span>{formatDate(event.event_date)}</span>
            </div>
            {event.location && (
              <div className="flex items-center gap-2">
                <MapPinIcon className="w-4 h-4 text-[#002B5C]" />
                <span className="truncate">{event.location}</span>
              </div>
            )}
            <div className="flex items-center gap-2">
              <UsersIcon className="w-4 h-4 text-[#002B5C]" />
              <span>{event.total_tickets - event.available_tickets} / {event.total_tickets} peserta</span>
            </div>
          </div>
        </div>
      </div>
    </Link>
  );
}
