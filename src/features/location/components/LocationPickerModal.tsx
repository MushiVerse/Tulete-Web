import React, { useState, useCallback, useRef, useEffect } from 'react';
import { GoogleMap, Marker, MarkerF, type Libraries } from '@react-google-maps/api';
import usePlacesAutocomplete, {
  getGeocode,
  getLatLng,
} from 'use-places-autocomplete';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '../../../shared/components/ui/Dialog';
import { Button } from '../../../shared/components/ui/Button';
import { Input } from '../../../shared/components/ui/Input';
import { MapPin, Navigation, Search, Check, Sparkles, AlertCircle, ImagePlus, Loader2, X, History, Clock, Plus, Minus, RotateCw, Crosshair, Maximize2, Target, Layers, Pencil, Trash2 } from 'lucide-react';
import { useLocationStore, SavedLocation } from '../store/useLocationStore';
import { useThemeStore } from '../../../core/theme/useThemeStore';
import { motion, AnimatePresence } from 'framer-motion';
import { storageService } from '../../../core/services/storageService';
import { locationService } from '../services/locationService';

const containerStyle = {
  width: '100%',
  height: '200px',
  borderRadius: '0.75rem',
};

// Default map center (Dodoma, Tanzania)
const defaultCenter = {
  lat: -6.1630,
  lng: 35.7516,
};

const darkMapStyles = [
  { elementType: "geometry", stylers: [{ color: "#242f3e" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#242f3e" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#746855" }] },
  { featureType: "administrative.locality", elementType: "labels.text.fill", stylers: [{ color: "#d59563" }] },
  { featureType: "poi", elementType: "labels", stylers: [{ visibility: "off" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#38414e" }] },
  { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: "#212a37" }] },
  { featureType: "road", elementType: "labels.text.fill", stylers: [{ color: "#9ca5b3" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#746855" }] },
  { featureType: "road.highway", elementType: "geometry.stroke", stylers: [{ color: "#1f2835" }] },
  { featureType: "road.highway", elementType: "labels.text.fill", stylers: [{ color: "#f3d19c" }] },
  { featureType: "transit", elementType: "geometry", stylers: [{ color: "#2f3948" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#17263c" }] },
  { featureType: "water", elementType: "labels.text.fill", stylers: [{ color: "#515c6d" }] },
  { featureType: "water", elementType: "labels.text.stroke", stylers: [{ color: "#17263c" }] },
];

const lightMapStyles = [
  { featureType: "poi", elementType: "labels", stylers: [{ visibility: "off" }] },
];

// We load the script globally — must be defined outside the component to prevent re-renders
export const GOOGLE_MAPS_LIBRARIES: Libraries = ["places"];

export const LocationPickerModal = ({ 
  isOpen, 
  onClose,
  isLoaded
}: { 
  isOpen: boolean; 
  onClose: () => void;
  isLoaded: boolean;
}) => {

  const {
    addSavedLocation,
    updateSavedLocation,
    removeSavedLocation,
    clearSavedLocations,
    currentLocation,
    savedLocations,
    setCurrentLocation,
  } = useLocationStore();
  const { isDark } = useThemeStore();
  
  const [mapCenter, setMapCenter] = useState(
    currentLocation ? { lat: currentLocation.lat, lng: currentLocation.lng } : defaultCenter
  );
  const [selectedPos, setSelectedPos] = useState<{lat: number, lng: number} | null>(
    currentLocation ? { lat: currentLocation.lat, lng: currentLocation.lng } : null
  );
  
  const [addressText, setAddressText] = useState('');
  const [specificInstructions, setSpecificInstructions] = useState('');
  const [editingLocationId, setEditingLocationId] = useState<string | null>(null);
  const [existingImageUrl, setExistingImageUrl] = useState<string | undefined>(undefined);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [landmarkError, setLandmarkError] = useState<string | null>(null);
  const [hasPickedNewPoint, setHasPickedNewPoint] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<'pinned' | 'matched' | null>(null);
  const [outsideTapNotice, setOutsideTapNotice] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [fallbackSuggestions, setFallbackSuggestions] = useState<Array<{ place_id: string; description: string; lat: number; lng: number }>>([]);
  
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [mapTypeId, setMapTypeId] = useState<'roadmap' | 'hybrid'>('roadmap');
  const [isUserTyping, setIsUserTyping] = useState(false);
  // Adjust container height based on fullscreen mode
  const dynamicContainerStyle = {
    ...containerStyle,
    height: isFullScreen ? '80vh' : containerStyle.height,
  };

  const fileInputRef = useRef<HTMLInputElement>(null);
  const landmarkInputRef = useRef<HTMLInputElement>(null);
  const landmarkSectionRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const prevIdlePosRef = useRef<{ lat: number; lng: number } | null>(null);
  const isInitialMapLoadRef = useRef<boolean>(true);
  const outsideNoticeTimerRef = useRef<number | null>(null);

  const isProcessInProgress =
    hasPickedNewPoint ||
    Boolean(editingLocationId) ||
    isUserTyping ||
    Boolean(specificInstructions.trim()) ||
    isLocating ||
    isUploading ||
    Boolean(selectedImage);

  // Reset transient modal session state whenever modal opens
  useEffect(() => {
    if (isOpen) {
      isInitialMapLoadRef.current = true;
      prevIdlePosRef.current = null;
      setHasPickedNewPoint(false);
      setEditingLocationId(null);
      setExistingImageUrl(undefined);
      setConfirmClearAll(false);
      setGpsStatus(null);
      setLandmarkError(null);
      setOutsideTapNotice(false);
      setSpecificInstructions('');
      setSelectedImage(null);
      setPreviewUrl((prev) => {
        if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
        return null;
      });
      if (currentLocation) {
        setMapCenter({ lat: currentLocation.lat, lng: currentLocation.lng });
        setSelectedPos({ lat: currentLocation.lat, lng: currentLocation.lng });
        setAddressText(currentLocation.address || '');
      }
    }
    return () => {
      if (outsideNoticeTimerRef.current) {
        window.clearTimeout(outsideNoticeTimerRef.current);
      }
    };
  }, [isOpen]);

  // Clean up blob preview URL
  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setSelectedImage(file);
      setExistingImageUrl(undefined);
      if (previewUrl && previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(URL.createObjectURL(file));
    }
  };

  const removeImage = () => {
    setSelectedImage(null);
    setExistingImageUrl(undefined);
    if (previewUrl && previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const {
    ready,
    value: searchValue,
    suggestions: { status, data },
    setValue,
    clearSuggestions,
  } = usePlacesAutocomplete({
    requestOptions: {},
    debounce: 300,
  });

  // Fetch OpenStreetMap Nominatim fallback suggestions ONLY when user is actively typing in search field
  useEffect(() => {
    if (isUserTyping && status !== 'OK' && searchValue.trim().length > 2) {
      const controller = new AbortController();
      const timer = setTimeout(async () => {
        try {
          const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(searchValue)}&limit=5`, {
            headers: { 'Accept-Language': 'en' },
            signal: controller.signal,
          });
          if (res.ok) {
            const json = await res.json();
            if (Array.isArray(json)) {
              setFallbackSuggestions(json.map((item: any) => ({
                place_id: String(item.place_id),
                description: item.display_name,
                lat: parseFloat(item.lat),
                lng: parseFloat(item.lon),
              })));
            }
          }
        } catch (e) {
          // ignore error
        }
      }, 350);
      return () => {
        clearTimeout(timer);
        controller.abort();
      };
    } else {
      setFallbackSuggestions([]);
    }
  }, [searchValue, status, isUserTyping]);

  const handleSelect = async (val: string) => {
    setIsUserTyping(false);
    setValue(val, false);
    clearSuggestions();
    setFallbackSuggestions([]);

    try {
      const results = await getGeocode({ address: val });
      const { lat, lng } = await getLatLng(results[0]);
      setMapCenter({ lat, lng });
      setSelectedPos({ lat, lng });
      setAddressText(results[0].formatted_address);
      setHasPickedNewPoint(true);
      setGpsStatus(null);
      setLandmarkError(null);
      if (mapRef.current) {
        mapRef.current.panTo({ lat, lng });
        mapRef.current.setZoom(16);
      }
    } catch (error) {
      console.error('Google Places Geocode error:', error);
    }
  };

  const handleFallbackSelect = (item: { description: string; lat: number; lng: number }) => {
    setIsUserTyping(false);
    setValue(item.description, false);
    clearSuggestions();
    setFallbackSuggestions([]);
    setMapCenter({ lat: item.lat, lng: item.lng });
    setSelectedPos({ lat: item.lat, lng: item.lng });
    setAddressText(item.description);
    setHasPickedNewPoint(true);
    setGpsStatus(null);
    setLandmarkError(null);
    if (mapRef.current) {
      mapRef.current.panTo({ lat: item.lat, lng: item.lng });
      mapRef.current.setZoom(16);
    }
  };

  const getShortAreaLabel = (addr: string): string => {
    if (!addr) return '';
    const cleaned = addr.replace(/^[A-Z0-9]{4,8}\+[A-Z0-9]{2,4}(,\s*)?/i, '').trim();
    const parts = cleaned
      .split(',')
      .map((p) => p.trim())
      .filter((p) => p.length > 1 && !/^[A-Z0-9]{4,8}\+[A-Z0-9]{2,4}$/i.test(p));
    const candidate = parts[0] || '';
    if (
      !candidate ||
      /^(current location|selected map location|custom map location|dar es salaam|tanzania)$/i.test(candidate)
    ) {
      return '';
    }
    return candidate.length > 26 ? `${candidate.slice(0, 26).trim()}…` : candidate;
  };

  const handleUseCurrentLocation = useCallback(async () => {
    setIsLocating(true);
    setIsUserTyping(false);
    clearSuggestions();
    setFallbackSuggestions([]);
    try {
      const loc = await locationService.detectUserLocation();
      prevIdlePosRef.current = { lat: loc.lat, lng: loc.lng };
      setMapCenter({ lat: loc.lat, lng: loc.lng });
      setSelectedPos({ lat: loc.lat, lng: loc.lng });
      setAddressText(loc.address);
      setValue(loc.address, false);
      setHasPickedNewPoint(true);
      setLandmarkError(null);
      if (mapRef.current) {
        mapRef.current.panTo({ lat: loc.lat, lng: loc.lng });
        mapRef.current.setZoom(16);
      }

      // If GPS is right on top of a previously named spot (~75m), pre-fill it for 1-tap confirmation
      const matchedSaved = savedLocations.find(
        (s) =>
          Boolean(s.specificInstructions?.trim()) &&
          Math.abs(s.lat - loc.lat) < 0.0007 &&
          Math.abs(s.lng - loc.lng) < 0.0007
      );

      if (matchedSaved && matchedSaved.specificInstructions?.trim()) {
        setSpecificInstructions(matchedSaved.specificInstructions.trim());
        setGpsStatus('matched');
        window.setTimeout(() => {
          landmarkSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 250);
      } else {
        setGpsStatus('pinned');
        window.setTimeout(() => {
          landmarkSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          window.setTimeout(() => {
            landmarkInputRef.current?.focus();
          }, 200);
        }, 260);
      }
    } catch (error) {
      console.error('Location detection failed:', error);
    } finally {
      setIsLocating(false);
    }
  }, [setValue, clearSuggestions, savedLocations]);

  const updateSelectedLocation = useCallback(async (lat: number, lng: number, markUserPicked = true) => {
    setSelectedPos({ lat, lng });
    if (markUserPicked) {
      setHasPickedNewPoint(true);
      setGpsStatus(null);
      setLandmarkError(null);
    }
    setIsUserTyping(false);
    clearSuggestions();
    setFallbackSuggestions([]);
    try {
      const results = await getGeocode({ location: { lat, lng } });
      if (results[0] && results[0].formatted_address) {
        const rawAddr = results[0].formatted_address;
        const cleanedAddr = rawAddr.replace(/^[A-Z0-9]{4,8}\+[A-Z0-9]{2,4}(,\s*)?/i, '').trim() || rawAddr;
        setAddressText(cleanedAddr);
        setValue(cleanedAddr, false);
        return;
      }
    } catch (err) {
      // ignore
    }

    try {
      const fallbackAddress = await locationService.reverseGeocode(lat, lng);
      setAddressText(fallbackAddress);
      setValue(fallbackAddress, false);
    } catch (fallbackErr) {
      setAddressText('Selected Map Location');
    }
  }, [setValue, clearSuggestions]);

  const onMapClick = useCallback((e: google.maps.MapMouseEvent) => {
    if (!e.latLng) return;
    const lat = e.latLng.lat();
    const lng = e.latLng.lng();
    updateSelectedLocation(lat, lng, true);
  }, [updateSelectedLocation]);

  // Auto-select center when map dragging stops
  const handleMapIdle = useCallback(() => {
    if (!mapRef.current) return;
    const center = mapRef.current.getCenter();
    if (!center) return;

    const lat = center.lat();
    const lng = center.lng();

    if (
      prevIdlePosRef.current &&
      Math.abs(prevIdlePosRef.current.lat - lat) < 0.00005 &&
      Math.abs(prevIdlePosRef.current.lng - lng) < 0.00005
    ) {
      return;
    }

    prevIdlePosRef.current = { lat, lng };
    const isFirstIdle = isInitialMapLoadRef.current;
    isInitialMapLoadRef.current = false;
    updateSelectedLocation(lat, lng, !isFirstIdle);
  }, [updateSelectedLocation]);

  const focusLandmarkField = (message: string) => {
    setLandmarkError(message);
    landmarkSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => {
      landmarkInputRef.current?.focus();
    }, 180);
  };

  const handleOutsideBlocked = (e: Event) => {
    if (!isProcessInProgress) return;
    e.preventDefault();
    setOutsideTapNotice(true);
    if (selectedPos && specificInstructions.trim().length < 2) {
      focusLandmarkField('Please enter your exact delivery spot, then click "Set Location".');
    }
    if (outsideNoticeTimerRef.current) {
      window.clearTimeout(outsideNoticeTimerRef.current);
    }
    outsideNoticeTimerRef.current = window.setTimeout(() => setOutsideTapNotice(false), 3500);
  };

  const handleCancelClose = () => {
    if (isUploading) return;
    setHasPickedNewPoint(false);
    setEditingLocationId(null);
    setExistingImageUrl(undefined);
    setConfirmClearAll(false);
    setGpsStatus(null);
    setLandmarkError(null);
    setOutsideTapNotice(false);
    setSpecificInstructions('');
    removeImage();
    onClose();
  };

  const handleStartEdit = (loc: SavedLocation) => {
    setEditingLocationId(loc.id);
    setConfirmClearAll(false);
    setGpsStatus(null);
    setLandmarkError(null);
    setOutsideTapNotice(false);
    prevIdlePosRef.current = { lat: loc.lat, lng: loc.lng };
    setMapCenter({ lat: loc.lat, lng: loc.lng });
    setSelectedPos({ lat: loc.lat, lng: loc.lng });
    setAddressText(loc.address || '');
    setValue(loc.address || '', false);
    setSpecificInstructions(loc.specificInstructions || '');
    setSelectedImage(null);
    setExistingImageUrl(loc.imageUrl || undefined);
    setPreviewUrl((prev) => {
      if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
      return loc.imageUrl || null;
    });
    if (mapRef.current) {
      mapRef.current.panTo({ lat: loc.lat, lng: loc.lng });
      mapRef.current.setZoom(16);
    }
    window.setTimeout(() => {
      landmarkSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      window.setTimeout(() => landmarkInputRef.current?.focus(), 180);
    }, 150);
  };

  const handleCancelEdit = () => {
    setEditingLocationId(null);
    setExistingImageUrl(undefined);
    setSpecificInstructions('');
    setLandmarkError(null);
    setHasPickedNewPoint(false);
    removeImage();
  };

  const handleDeleteSaved = (id: string) => {
    if (editingLocationId === id) {
      handleCancelEdit();
    }
    removeSavedLocation(id);
  };

  const handleClearAllDestinations = () => {
    clearSavedLocations();
    setEditingLocationId(null);
    setExistingImageUrl(undefined);
    setConfirmClearAll(false);
    setHasPickedNewPoint(false);
    setSpecificInstructions('');
    setAddressText('');
    setValue('', false);
    setLandmarkError(null);
    removeImage();
  };

  const handleSaveLocation = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isUploading) return;

    if (!selectedPos) {
      focusLandmarkField('Please pick a location on the map first.');
      return;
    }

    const trimmedLandmark = specificInstructions.trim();
    if (!trimmedLandmark) {
      focusLandmarkField('Please enter your exact spot (e.g. Home, near NSSF office, blue gate).');
      return;
    }
    if (trimmedLandmark.length < 2) {
      focusLandmarkField('Please enter at least 2 characters so your rider can identify the spot.');
      return;
    }

    setLandmarkError(null);
    let imageUrl: string | undefined = existingImageUrl;
    if (selectedImage) {
      setIsUploading(true);
      try {
        imageUrl = await storageService.uploadFile(selectedImage, 'location_images');
      } catch (error) {
        console.error('Failed to upload location image:', error);
      } finally {
        setIsUploading(false);
      }
    }

    const locationData = {
      address: addressText || 'Custom Map Location',
      lat: selectedPos.lat,
      lng: selectedPos.lng,
      specificInstructions: trimmedLandmark,
      imageUrl,
    };

    if (editingLocationId) {
      updateSavedLocation(editingLocationId, locationData, true);
    } else {
      addSavedLocation(locationData);
    }

    setHasPickedNewPoint(false);
    setEditingLocationId(null);
    setExistingImageUrl(undefined);
    setConfirmClearAll(false);
    setGpsStatus(null);
    setOutsideTapNotice(false);
    setSpecificInstructions('');
    removeImage();
    onClose();
  };

  const handleQuickSelect = (loc: SavedLocation) => {
    setCurrentLocation(loc);
    setHasPickedNewPoint(false);
    setEditingLocationId(null);
    setExistingImageUrl(undefined);
    setConfirmClearAll(false);
    setGpsStatus(null);
    setLandmarkError(null);
    setOutsideTapNotice(false);
    onClose();
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) {
          handleCancelClose();
        }
      }}
    >
      <DialogContent
        onInteractOutside={handleOutsideBlocked}
        onPointerDownOutside={handleOutsideBlocked}
        onEscapeKeyDown={handleOutsideBlocked}
        className="sm:max-w-[550px] p-0 overflow-hidden bg-card flex flex-col max-h-screen w-[95vw] sm:w-full"
      >
        <DialogHeader className="p-5 border-b border-border bg-gradient-to-r from-primary/10 to-transparent relative overflow-hidden shrink-0">
          <DialogTitle className="text-xl font-extrabold flex flex-col gap-1 text-foreground relative z-10">
            <span className="flex items-center gap-2">
              <MapPin className="w-6 h-6 text-primary" />
              Where to? 🛵
            </span>
            <span className="text-xs font-semibold text-muted-foreground mt-1 leading-relaxed">
              Set your location to see accurate pricing and exact delivery times. ✨
            </span>
          </DialogTitle>
          <div className="absolute -right-4 -top-4 w-24 h-24 bg-primary/10 rounded-full blur-2xl" />
        </DialogHeader>

        <form onSubmit={handleSaveLocation} noValidate className="flex flex-col flex-1 min-h-0 overflow-hidden">
        <div className="p-5 space-y-5 overflow-y-auto flex-1 hide-scrollbar scrollbar-none" style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
          {/* Quick Select Saved Locations */}
          {savedLocations.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-extrabold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5" />
                  <span>Saved Destinations</span>
                  <span className="notranslate text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-muted text-foreground" translate="no">
                    {savedLocations.length}
                  </span>
                </label>

                {confirmClearAll ? (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold text-destructive">Clear all?</span>
                    <button
                      type="button"
                      onClick={handleClearAllDestinations}
                      className="text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-destructive text-white hover:bg-destructive/90 transition-colors cursor-pointer"
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(false)}
                      className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-muted text-foreground hover:bg-accent dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                    >
                      No
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(true)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-muted-foreground hover:text-destructive transition-colors cursor-pointer px-2 py-0.5 rounded-md hover:bg-destructive/10"
                    title="Clear all saved destinations"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear All</span>
                  </button>
                )}
              </div>

              <div className="flex gap-3 overflow-x-auto pb-2 snap-x hide-scrollbar scrollbar-none" style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
                {savedLocations.map((loc) => {
                  const isEditingThis = editingLocationId === loc.id;
                  const isActiveThis = currentLocation?.id === loc.id;
                  return (
                    <div
                      key={loc.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleQuickSelect(loc)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleQuickSelect(loc);
                        }
                      }}
                      className={`snap-start shrink-0 w-[220px] text-left p-3 rounded-xl border transition-all shadow-sm group cursor-pointer ${
                        isEditingThis
                          ? 'border-amber-500 bg-amber-500/10 ring-2 ring-amber-500/30'
                          : isActiveThis
                            ? 'border-primary bg-primary/10 dark:bg-primary/15'
                            : 'border-border bg-card hover:border-primary hover:bg-primary/10 dark:hover:bg-primary/15'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <div className={`mt-0.5 p-1 rounded-full shrink-0 ${
                          isEditingThis
                            ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
                            : 'bg-primary/10 text-primary'
                        }`}>
                          <MapPin className="w-3.5 h-3.5" />
                        </div>
                        <div className="notranslate flex-1 min-w-0" translate="no">
                          <p className="font-bold text-sm text-foreground truncate">
                            {loc.specificInstructions?.trim() || loc.address}
                          </p>
                          <p className="text-xs text-muted-foreground truncate mt-0.5">
                            {loc.specificInstructions?.trim() ? loc.address : 'Saved pin'}
                          </p>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0 -mt-0.5 -mr-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleStartEdit(loc);
                            }}
                            title="Update this destination"
                            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                              isEditingThis
                                ? 'bg-amber-500 text-white'
                                : 'text-muted-foreground hover:text-primary hover:bg-primary/15'
                            }`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteSaved(loc.id);
                            }}
                            title="Remove this destination"
                            className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/15 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {editingLocationId && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs">
              <div className="flex items-center gap-2 min-w-0 text-amber-800 dark:text-amber-300 font-bold">
                <Pencil className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Updating saved destination — adjust pin or name &amp; save</span>
              </div>
              <button
                type="button"
                onClick={handleCancelEdit}
                className="text-[11px] font-extrabold text-foreground hover:text-primary px-2 py-0.5 rounded-md bg-background/80 border border-border shrink-0 cursor-pointer"
              >
                New instead
              </button>
            </div>
          )}

          {/* Search Box */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              value={searchValue}
              onChange={(e) => {
                setIsUserTyping(true);
                setValue(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                }
              }}
              onFocus={() => {
                if (searchValue.trim().length > 0) {
                  setIsUserTyping(true);
                }
              }}
              onBlur={() => {
                setTimeout(() => setIsUserTyping(false), 250);
              }}
              placeholder="Search for area, street name..."
              className="pl-10 bg-muted/50 border-border focus:bg-card transition-colors"
            />
            {isUserTyping && (status === "OK" || fallbackSuggestions.length > 0) && (
              <ul className="absolute z-20 w-full mt-1 bg-card border border-border rounded-lg shadow-lg max-h-60 overflow-y-auto hide-scrollbar scrollbar-none" style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
                {status === "OK" && data.map(({ place_id, description }) => (
                  <li
                    key={place_id}
                    role="option"
                    aria-selected={false}
                    className="p-3 hover:bg-accent dark:hover:bg-zinc-800 hover:text-foreground dark:hover:text-white cursor-pointer text-sm font-medium transition-colors border-b border-border last:border-0 text-foreground"
                    onMouseDown={() => handleSelect(description)}
                  >
                    {description}
                  </li>
                ))}
                {status !== "OK" && fallbackSuggestions.map((item) => (
                  <li
                    key={item.place_id}
                    role="option"
                    aria-selected={false}
                    className="p-3 hover:bg-accent dark:hover:bg-zinc-800 hover:text-foreground dark:hover:text-white cursor-pointer text-sm font-medium transition-colors border-b border-border last:border-0 text-foreground"
                    onMouseDown={() => handleFallbackSelect(item)}
                  >
                    {item.description}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <Button 
            type="button"
            variant="outline" 
            className={`w-full justify-start gap-2 border-primary/40 text-primary dark:border-primary/50 transition-all font-extrabold py-6 rounded-xl shadow-sm cursor-pointer ${
              isLocating
                ? 'bg-primary/15 animate-pulse'
                : 'hover:bg-primary/15 dark:hover:bg-primary/20 hover:text-primary dark:hover:text-primary hover:border-primary'
            }`}
            onClick={handleUseCurrentLocation}
            disabled={isLocating}
          >
            <Navigation className={`w-5 h-5 ${isLocating ? 'animate-bounce' : ''}`} />
            {isLocating ? 'Locating you...' : 'Use Current Location 📍'}
          </Button>

          {/* Map Area */}
          <motion.div 
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="relative rounded-2xl overflow-hidden shadow-inner bg-card"
          >
            {isLoaded ? (
              <>
                <GoogleMap
                  mapContainerStyle={dynamicContainerStyle}
                  center={mapCenter}
                  zoom={14}
                  onClick={onMapClick}
                  onIdle={handleMapIdle}
                  onLoad={(map) => { mapRef.current = map; }}
                  mapTypeId={mapTypeId}
                  options={{
                    disableDefaultUI: true,
                    zoomControl: false,
                    gestureHandling: 'greedy',
                    streetViewControl: false,
                    mapTypeControl: false,
                    fullscreenControl: false,
                    styles: mapTypeId === 'hybrid' ? [] : (isDark ? darkMapStyles : lightMapStyles),
                  }}
                >
                  {/* One‑hand toolbar – top‑left for thumb reach */}
                  <div className="absolute left-2 top-2 flex flex-col bg-card/90 border border-border text-foreground rounded-lg shadow-md p-1 space-y-1 backdrop-blur z-10">
                    <button
                      type="button"
                      onClick={() => {
                        const map = mapRef.current;
                        if (map) map.setZoom((map.getZoom() || 14) + 1);
                      }}
                      className="p-1 hover:bg-primary/15 dark:hover:bg-primary/25 hover:text-primary rounded transition-colors cursor-pointer"
                      title="Zoom In"
                    >
                      <Plus className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const map = mapRef.current;
                        if (map) map.setZoom((map.getZoom() || 14) - 1);
                      }}
                      className="p-1 hover:bg-primary/15 dark:hover:bg-primary/25 hover:text-primary rounded transition-colors cursor-pointer"
                      title="Zoom Out"
                    >
                      <Minus className="w-5 h-5" />
                    </button>
                    <button type="button" onClick={handleUseCurrentLocation} className="p-1 hover:bg-primary/15 dark:hover:bg-primary/25 hover:text-primary rounded transition-colors cursor-pointer" title="My Location">
                      <Crosshair className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setMapTypeId(prev => (prev === 'roadmap' ? 'hybrid' : 'roadmap'))}
                      className={`p-1 rounded transition-colors cursor-pointer ${
                        mapTypeId === 'hybrid'
                          ? 'bg-primary text-primary-foreground font-bold shadow-xs'
                          : 'hover:bg-primary/15 dark:hover:bg-primary/25 hover:text-primary'
                      }`}
                      title={mapTypeId === 'hybrid' ? 'Switch to Standard Map' : 'Switch to Satellite View'}
                    >
                      <Layers className="w-5 h-5" />
                    </button>
                    <button type="button" onClick={() => setIsFullScreen(prev => !prev)} className="p-1 hover:bg-primary/15 dark:hover:bg-primary/25 hover:text-primary rounded transition-colors cursor-pointer" title="Toggle Fullscreen">
                      <Maximize2 className="w-4 h-4" />
                    </button>
                  </div>
                </GoogleMap>

                {/* Sleek Centered Location Target Pin with Thin Pointer Tip */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                  <div className="relative flex flex-col items-center -translate-y-full mb-1">
                    {/* Address / Landmark Pill Badge above Marker */}
                    <div className="mb-1.5 bg-slate-900/90 dark:bg-slate-100/95 text-white dark:text-slate-900 text-[10px] font-bold px-2.5 py-0.5 rounded-full shadow-lg border border-white/20 dark:border-black/20 tracking-tight flex items-center gap-1.5 backdrop-blur-xs max-w-[200px]">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                      <span className="truncate">{addressText || 'Move map to select location'}</span>
                    </div>

                    {/* Compact Pin Head with Thin Downward Pointer Tip */}
                    <div className="relative flex flex-col items-center">
                      <div className="absolute -inset-1 bg-primary/30 rounded-full animate-ping" />
                      <div className="relative bg-primary text-primary-foreground p-1.5 rounded-full shadow-md border border-white dark:border-slate-900 flex items-center justify-center">
                        <MapPin className="w-4 h-4 fill-current text-white" />
                      </div>
                      {/* Thin Pointer Tip */}
                      <div className="w-0.5 h-2.5 bg-primary rounded-b-full shadow-xs -mt-0.5" />
                    </div>

                    {/* Ground Target Dot Shadow */}
                    <div className="w-2.5 h-0.5 bg-black/50 rounded-full blur-[0.5px] mt-0.5" />
                  </div>
                </div>
              </>
            ) : (
              <div className="w-full h-[200px] bg-muted flex items-center justify-center animate-pulse">
                <span className="text-muted-foreground font-medium">Loading Map...</span>
              </div>
            )}
          </motion.div>

          {/* Specific Instructions input appears only if location is selected */}
          <AnimatePresence>
          {selectedPos && (
            <motion.div 
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="space-y-4 overflow-hidden"
            >
              <div
                ref={landmarkSectionRef}
                className={`rounded-2xl p-4 border-2 transition-all space-y-3 shadow-sm ${
                  landmarkError
                    ? 'border-destructive/70 bg-destructive/[0.06] dark:bg-destructive/[0.12]'
                    : specificInstructions.trim().length >= 2
                      ? 'border-emerald-500/50 bg-emerald-500/[0.06] dark:bg-emerald-500/[0.10]'
                      : 'border-primary/50 bg-primary/[0.06] dark:bg-primary/[0.11]'
                }`}
              >
                {gpsStatus && (
                  <div className="flex items-center gap-2 text-[11px] font-bold px-3 py-2 rounded-xl bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30">
                    <Navigation className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>
                      {gpsStatus === 'matched'
                        ? 'GPS matched your saved spot! Tap "Set Location" below or edit if needed.'
                        : `GPS pinned${getShortAreaLabel(addressText) ? ` near ${getShortAreaLabel(addressText)}` : ''}! Just tap a quick tag or add your gate/house name below.`}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="location-landmark-input" className="text-sm font-extrabold text-foreground flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-primary shrink-0" />
                    <span>Exact Delivery Spot</span>
                    <span className="text-destructive">*</span>
                  </label>
                  {specificInstructions.trim().length >= 2 ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-300/70 dark:border-emerald-700/60">
                      <Check className="w-3 h-3" /> Ready
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30">
                      Required
                    </span>
                  )}
                </div>

                <Input
                  id="location-landmark-input"
                  ref={landmarkInputRef}
                  required
                  minLength={2}
                  error={landmarkError || undefined}
                  icon={<MapPin className="w-4 h-4 text-primary" />}
                  rightElement={
                    specificInstructions.trim() ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSpecificInstructions('');
                          setLandmarkError(null);
                        }}
                        title="Clear exact spot"
                        className="p-1 rounded-full text-muted-foreground hover:text-foreground dark:hover:text-white hover:bg-accent dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    ) : undefined
                  }
                  placeholder="e.g. Home, near NSSF office, blue gate, Room 4..."
                  value={specificInstructions}
                  onChange={(e) => {
                    setSpecificInstructions(e.target.value);
                    if (landmarkError && e.target.value.trim().length >= 2) {
                      setLandmarkError(null);
                    }
                  }}
                  className="notranslate bg-background dark:bg-zinc-950 text-foreground placeholder:text-muted-foreground/80 border-2 border-primary/40 dark:border-primary/50 hover:border-primary/70 focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/20 h-12 rounded-xl font-medium shadow-xs"
                  translate="no"
                />

                {/* Quick 1-tap spot-name suggestions */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] font-semibold text-muted-foreground mr-0.5">Quick fill:</span>
                  {(() => {
                    const shortArea = gpsStatus === 'pinned' ? getShortAreaLabel(addressText) : '';
                    const chips = shortArea
                      ? [`Near ${shortArea}`, 'Home', 'Office', 'Hostel', 'Main Gate', 'Call on arrival']
                      : ['Home', 'Office', 'Hostel', 'Main Gate', 'Call on arrival'];
                    return chips.map((chip) => {
                      const isActive = specificInstructions.trim().toLowerCase() === chip.toLowerCase();
                      return (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => {
                            const current = specificInstructions.trim();
                            if (!current) {
                              setSpecificInstructions(chip);
                            } else if (current.toLowerCase().includes(chip.toLowerCase())) {
                              return;
                            } else {
                              setSpecificInstructions(`${current}, ${chip}`);
                            }
                            setLandmarkError(null);
                          }}
                          className={`text-[11px] font-bold px-2.5 py-1 rounded-full border transition-all cursor-pointer active:scale-95 ${
                            isActive
                              ? 'bg-primary text-white border-primary shadow-xs'
                              : 'bg-background dark:bg-zinc-900 text-foreground dark:text-zinc-100 border-border dark:border-zinc-700 hover:bg-primary hover:text-white dark:hover:bg-primary dark:hover:text-white hover:border-primary'
                          }`}
                        >
                          + {chip}
                        </button>
                      );
                    });
                  })()}
                </div>

                <p className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 text-primary/80 shrink-0" />
                  <span>Tell the rider your house, gate, building, or nearby place so delivery is fast & easy to reuse.</span>
                </p>
              </div>

              {/* Optional Image Upload */}
              <div className="space-y-2 pt-2 border-t border-border/40">
                <label className="text-sm font-bold text-foreground flex items-center justify-between">
                  <span>Photo of Location <span className="text-muted-foreground font-normal">(Optional)</span></span>
                </label>
                
                {previewUrl ? (
                  <div className="relative w-full h-32 rounded-xl overflow-hidden border border-border group">
                    <img src={previewUrl} alt="Location preview" className="w-full h-full object-cover" />
                    <button 
                      type="button"
                      onClick={removeImage}
                      className="absolute top-2 right-2 bg-background/80 backdrop-blur p-1.5 rounded-full text-foreground hover:bg-destructive hover:text-white transition-colors cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <button 
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full h-14 border-2 border-dashed border-border dark:border-zinc-700 hover:border-primary hover:bg-primary/10 dark:hover:bg-primary/15 transition-colors rounded-xl flex items-center justify-center gap-2 text-sm font-bold text-muted-foreground hover:text-primary cursor-pointer"
                  >
                    <ImagePlus className="w-5 h-5" />
                    Add a photo of your gate/door
                  </button>
                )}
                <input 
                  type="file" 
                  accept="image/*" 
                  className="hidden" 
                  ref={fileInputRef}
                  onChange={handleImageChange}
                />
              </div>
            </motion.div>
          )}
          </AnimatePresence>

        </div>

        <div className="p-4 sm:p-5 border-t border-border bg-muted/30 shrink-0 space-y-2">
          {outsideTapNotice && (
            <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-1.5 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>Please click &quot;Set Location&quot; to save your selection, or &quot;Cancel&quot; to discard.</span>
            </p>
          )}
          <div className="flex justify-between items-center gap-3">
            <Button
              type="button"
              variant="ghost"
              onClick={handleCancelClose}
              disabled={isUploading}
              className="text-muted-foreground hover:text-foreground dark:hover:text-white font-semibold cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={!selectedPos || isUploading}
              className="font-bold shadow-md gap-2 cursor-pointer"
            >
              {isUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              {isUploading ? (
                <span key="uploading">Uploading...</span>
              ) : editingLocationId ? (
                <span key="update">Update Location</span>
              ) : (
                <span key="set">Set Location</span>
              )}
            </Button>
          </div>
        </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};
