import { AfterViewInit, Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

interface PaintColor {
  id: string;
  name: string;
  hex: string;
  family: string;
}

interface SavedDesign {
  id: string;
  remoteId?: string;
  name: string;
  imageName: string;
  color: PaintColor;
  image: string;
  createdAt: string;
}

interface Account {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
}

@Component({
  selector: 'app-root',
  imports: [CommonModule, FormsModule],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App implements AfterViewInit, OnDestroy, OnInit {
  @ViewChild('paintCanvas') private canvasRef!: ElementRef<HTMLCanvasElement>;

  readonly defaultImage = '/sample-room.svg';
  readonly colors: PaintColor[] = [
    { id: 'misty-morning', name: 'Misty Morning', hex: '#D9DED2', family: 'Neutrals' },
    { id: 'soft-sage', name: 'Soft Sage', hex: '#A8B5A0', family: 'Greens' },
    { id: 'terracotta-clay', name: 'Terracotta Clay', hex: '#C77B62', family: 'Warm' },
    { id: 'deep-ocean', name: 'Deep Ocean', hex: '#506C78', family: 'Blues' },
    { id: 'buttercream', name: 'Buttercream', hex: '#E8D59D', family: 'Warm' },
    { id: 'rose-dust', name: 'Rose Dust', hex: '#C9918F', family: 'Warm' },
    { id: 'quiet-lavender', name: 'Quiet Lavender', hex: '#B4A9C3', family: 'Purples' },
    { id: 'paper-white', name: 'Paper White', hex: '#F1EEE7', family: 'Neutrals' },
    { id: 'forest-canopy', name: 'Forest Canopy', hex: '#637967', family: 'Greens' },
    { id: 'midnight-ink', name: 'Midnight Ink', hex: '#37434E', family: 'Blues' },
    { id: 'peach-fuzz', name: 'Peach Fuzz', hex: '#E6B49A', family: 'Warm' },
    { id: 'warm-stone', name: 'Warm Stone', hex: '#B5AA9C', family: 'Neutrals' }
  ];

  activePage: 'studio' | 'saved' | 'admin' | 'account' = 'studio';
  authMode: 'login' | 'register' = 'login';
  currentUser: Account | null = this.readSessionUser();
  accountName = '';
  accountEmail = '';
  accountPassword = '';
  authMessage = '';
  selectedColor = this.colors[0];
  imageName = 'sunlit-living-room.svg';
  roomTitle = 'Sunlit living room';
  opacity = 48;
  brushSize = 42;
  isAfter = true;
  isPainting = false;
  activeTool: 'brush' | 'eraser' = 'brush';
  statusMessage = '';
  savedDesigns: SavedDesign[] = this.readSavedDesigns();
  adminColors: PaintColor[] = [...this.colors];
  newColorName = '';
  newColorHex = '#82927B';
  private roomImage = new Image();
  private maskCanvas = document.createElement('canvas');
  private maskContext: CanvasRenderingContext2D | null = null;
  private context: CanvasRenderingContext2D | null = null;
  private objectUrl: string | null = null;
  private undoStack: ImageData[] = [];

  ngOnInit(): void {
    this.loadPalette();
  }

  ngAfterViewInit(): void {
    this.context = this.canvasRef.nativeElement.getContext('2d');
    this.maskContext = this.maskCanvas.getContext('2d');
    this.loadRoom(this.defaultImage, this.imageName);
  }

  ngOnDestroy(): void {
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
  }

  get savedCount(): number {
    return this.savedDesigns.length;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get isAdmin(): boolean {
    return this.currentUser?.role === 'admin';
  }

  openAdmin(): void {
    if (!this.isAdmin) {
      if (this.currentUser) {
        this.statusMessage = 'Administrator access is required to manage the palette.';
        this.activePage = 'studio';
      } else {
        this.authMessage = 'Sign in with an administrator account to manage the palette.';
        this.activePage = 'account';
      }
      return;
    }
    this.activePage = 'admin';
  }

  async authenticate(): Promise<void> {
    this.authMessage = '';
    const payload: Record<string, string> = { email: this.accountEmail, password: this.accountPassword };
    if (this.authMode === 'register') payload['name'] = this.accountName;
    try {
      const response = await fetch(`/api/auth/${this.authMode === 'register' ? 'register' : 'login'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const result = await response.json() as { error?: string; token?: string; user?: Account };
      if (!response.ok || !result.token || !result.user) {
        this.authMessage = result.error ?? 'Could not sign in. Please try again.';
        return;
      }
      sessionStorage.setItem('smart-paint-token', result.token);
      sessionStorage.setItem('smart-paint-user', JSON.stringify(result.user));
      this.currentUser = result.user;
      this.accountPassword = '';
      this.activePage = 'studio';
      this.statusMessage = `Welcome${result.user.name ? `, ${result.user.name}` : ''}.`;
    } catch {
      this.authMessage = 'The account service is unavailable. Start the API server and try again.';
    }
  }

  signOut(): void {
    sessionStorage.removeItem('smart-paint-token');
    sessionStorage.removeItem('smart-paint-user');
    this.currentUser = null;
    this.activePage = 'studio';
    this.statusMessage = 'You have signed out. Saved browser designs are still available.';
  }

  selectColor(color: PaintColor): void {
    this.selectedColor = color;
    this.redraw();
    this.statusMessage = `${color.name} selected`;
  }

  selectTool(tool: 'brush' | 'eraser'): void {
    this.activeTool = tool;
  }

  onPointerDown(event: PointerEvent): void {
    if (this.activePage !== 'studio' || event.button !== 0) return;
    const canvas = this.canvasRef.nativeElement;
    canvas.setPointerCapture(event.pointerId);
    this.isPainting = true;
    this.pushUndoState();
    this.paintPoint(event);
  }

  onPointerMove(event: PointerEvent): void {
    if (this.isPainting) this.paintPoint(event);
  }

  onPointerUp(): void {
    this.isPainting = false;
  }

  undo(): void {
    const previous = this.undoStack.pop();
    if (!previous || !this.maskContext) return;
    this.maskContext.putImageData(previous, 0, 0);
    this.redraw();
    this.statusMessage = 'Last brush stroke undone';
  }

  clearSelection(): void {
    if (!this.maskContext) return;
    this.pushUndoState();
    this.maskContext.clearRect(0, 0, this.maskCanvas.width, this.maskCanvas.height);
    this.redraw();
    this.statusMessage = 'Wall selection cleared';
  }

  togglePreview(): void {
    this.isAfter = !this.isAfter;
    this.redraw();
  }

  onOpacityChange(): void {
    this.redraw();
  }

  onImageSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      this.statusMessage = 'Choose a JPG, PNG, or WebP room photo.';
      input.value = '';
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      this.statusMessage = 'That photo is over 10 MB. Choose a smaller image.';
      input.value = '';
      return;
    }
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = URL.createObjectURL(file);
    this.imageName = file.name;
    this.roomTitle = file.name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' ');
    this.loadRoom(this.objectUrl, this.imageName);
    input.value = '';
  }

  downloadDesign(image = this.canvasRef.nativeElement.toDataURL('image/png')): void {
    const link = document.createElement('a');
    link.href = image;
    link.download = `${this.safeFilename(this.roomTitle)}-${this.safeFilename(this.selectedColor.name)}.png`;
    link.click();
  }

  saveDesign(): void {
    const image = this.canvasRef.nativeElement.toDataURL('image/png');
    const design: SavedDesign = {
      id: `${Date.now()}`,
      name: this.roomTitle,
      imageName: this.imageName,
      color: this.selectedColor,
      image,
      createdAt: new Date().toISOString()
    };
    this.savedDesigns = [design, ...this.savedDesigns];
    try {
      localStorage.setItem('smart-paint-designs', JSON.stringify(this.savedDesigns));
      this.statusMessage = 'Design saved to My designs';
      void this.syncProject(design);
    } catch {
      this.savedDesigns = this.savedDesigns.filter((item) => item.id !== design.id);
      this.statusMessage = 'Could not save this image. Your browser storage may be full.';
    }
  }

  openDesign(design: SavedDesign): void {
    this.selectedColor = design.color;
    this.roomTitle = design.name;
    this.imageName = `${design.name}.png`;
    this.loadRoom(design.image, this.imageName);
    this.activePage = 'studio';
    this.statusMessage = 'Saved design opened in the studio';
  }

  deleteDesign(designId: string): void {
    const removed = this.savedDesigns.find((design) => design.id === designId);
    this.savedDesigns = this.savedDesigns.filter((design) => design.id !== designId);
    localStorage.setItem('smart-paint-designs', JSON.stringify(this.savedDesigns));
    if (removed?.remoteId) void this.syncDeleteProject(removed.remoteId);
  }

  addColor(): void {
    const name = this.newColorName.trim();
    if (!name || !/^#[0-9a-f]{6}$/i.test(this.newColorHex)) {
      this.statusMessage = 'Enter a color name and a valid 6-digit HEX value.';
      return;
    }
    const color: PaintColor = {
      id: `custom-${Date.now()}`,
      name,
      hex: this.newColorHex.toUpperCase(),
      family: 'Custom'
    };
    this.adminColors = [color, ...this.adminColors];
    this.newColorName = '';
    this.savePalette();
    this.statusMessage = `${name} added to the palette`;
    void this.syncAddColor(color);
  }

  removeColor(colorId: string): void {
    this.adminColors = this.adminColors.filter((color) => color.id !== colorId);
    this.savePalette();
    void this.syncDeleteColor(colorId);
  }

  private loadRoom(source: string, name: string): void {
    this.roomImage = new Image();
    this.roomImage.onload = () => {
      const maxDimension = 1800;
      const scale = Math.min(1, maxDimension / Math.max(this.roomImage.naturalWidth, this.roomImage.naturalHeight));
      const width = Math.max(1, Math.round(this.roomImage.naturalWidth * scale));
      const height = Math.max(1, Math.round(this.roomImage.naturalHeight * scale));
      const canvas = this.canvasRef.nativeElement;
      canvas.width = width;
      canvas.height = height;
      this.maskCanvas.width = width;
      this.maskCanvas.height = height;
      this.undoStack = [];
      this.imageName = name;
      this.redraw();
    };
    this.roomImage.onerror = () => {
      this.statusMessage = 'This image could not be opened. Please choose another file.';
    };
    this.roomImage.src = source;
  }

  private redraw(): void {
    if (!this.context || !this.maskContext || !this.roomImage.complete || !this.roomImage.naturalWidth) return;
    const canvas = this.canvasRef.nativeElement;
    const ctx = this.context;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(this.roomImage, 0, 0, canvas.width, canvas.height);
    if (!this.isAfter) return;

    const overlay = document.createElement('canvas');
    overlay.width = canvas.width;
    overlay.height = canvas.height;
    const overlayContext = overlay.getContext('2d');
    if (!overlayContext) return;
    overlayContext.fillStyle = this.selectedColor.hex;
    overlayContext.fillRect(0, 0, overlay.width, overlay.height);
    overlayContext.globalCompositeOperation = 'destination-in';
    overlayContext.drawImage(this.maskCanvas, 0, 0);
    ctx.save();
    ctx.globalAlpha = this.opacity / 100;
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(overlay, 0, 0);
    ctx.restore();
  }

  private paintPoint(event: PointerEvent): void {
    const canvas = this.canvasRef.nativeElement;
    const bounds = canvas.getBoundingClientRect();
    const x = (event.clientX - bounds.left) * (canvas.width / bounds.width);
    const y = (event.clientY - bounds.top) * (canvas.height / bounds.height);
    const scale = canvas.width / bounds.width;
    const brush = this.brushSize * scale;
    const mask = this.maskContext;
    if (!mask) return;
    mask.save();
    mask.globalCompositeOperation = this.activeTool === 'eraser' ? 'destination-out' : 'source-over';
    mask.fillStyle = '#fff';
    mask.strokeStyle = '#fff';
    mask.lineCap = 'round';
    mask.lineJoin = 'round';
    mask.lineWidth = brush;
    mask.lineTo(x, y);
    mask.stroke();
    mask.beginPath();
    mask.arc(x, y, brush / 2, 0, Math.PI * 2);
    mask.fill();
    mask.beginPath();
    mask.moveTo(x, y);
    mask.restore();
    this.redraw();
  }

  private pushUndoState(): void {
    if (!this.maskContext || !this.maskCanvas.width || !this.maskCanvas.height) return;
    this.undoStack.push(this.maskContext.getImageData(0, 0, this.maskCanvas.width, this.maskCanvas.height));
    if (this.undoStack.length > 15) this.undoStack.shift();
  }

  private readSavedDesigns(): SavedDesign[] {
    try {
      const stored = localStorage.getItem('smart-paint-designs');
      return stored ? JSON.parse(stored) as SavedDesign[] : [];
    } catch {
      return [];
    }
  }

  private readSessionUser(): Account | null {
    try {
      const stored = sessionStorage.getItem('smart-paint-user');
      return stored ? JSON.parse(stored) as Account : null;
    } catch {
      return null;
    }
  }

  private loadPalette(): void {
    try {
      const stored = localStorage.getItem('smart-paint-palette');
      if (stored) this.adminColors = JSON.parse(stored) as PaintColor[];
    } catch {
      this.statusMessage = 'Could not read the saved palette; using the default colors.';
    }
    void this.syncLoadPalette();
  }

  private savePalette(): void {
    localStorage.setItem('smart-paint-palette', JSON.stringify(this.adminColors));
  }

  private safeFilename(value: string): string {
    return value.trim().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'room-design';
  }

  private async syncLoadPalette(): Promise<void> {
    try {
      const response = await fetch('/api/colors');
      if (!response.ok) throw new Error(`Palette request failed (${response.status}).`);
      const colors = await response.json() as Array<{ _id: string; name: string; hex: string; family: string }>;
      if (colors.length) {
        const remoteColors = colors.map((color) => ({ id: color._id, name: color.name, hex: color.hex, family: color.family }));
        const localCustomColors = this.adminColors.filter((color) => color.family === 'Custom' && !remoteColors.some((remote) => remote.hex === color.hex));
        this.adminColors = [...remoteColors, ...localCustomColors];
        this.savePalette();
        this.selectedColor = this.adminColors.find((color) => color.hex === this.selectedColor.hex) ?? this.adminColors[0];
      }
    } catch {
      this.statusMessage = 'API unavailable; using the palette saved in this browser.';
    }
  }

  private async syncAddColor(color: PaintColor): Promise<void> {
    try {
      const response = await fetch('/api/colors', {
        method: 'POST',
        headers: { ...this.authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: color.name, hex: color.hex, family: color.family })
      });
      if (!response.ok) throw new Error(`Palette save failed (${response.status}).`);
      const saved = await response.json() as { _id: string };
      this.adminColors = this.adminColors.map((item) => item.id === color.id ? { ...item, id: saved._id } : item);
      this.savePalette();
    } catch {
      this.statusMessage = 'Color added in this browser, but could not be synced to the API.';
    }
  }

  private async syncDeleteColor(colorId: string): Promise<void> {
    try {
      const response = await fetch(`/api/colors/${encodeURIComponent(colorId)}`, {
        method: 'DELETE',
        headers: this.authHeaders()
      });
      if (!response.ok && response.status !== 404) throw new Error(`Palette delete failed (${response.status}).`);
    } catch {
      this.statusMessage = 'Color removed in this browser, but could not be synced to the API.';
    }
  }

  private async syncProject(design: SavedDesign): Promise<void> {
    if (!this.currentUser) return;
    try {
      const response = await fetch('/api/projects', {
        method: 'POST',
        headers: { ...this.authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: design.name,
          colorName: design.color.name,
          colorHex: design.color.hex,
          imageName: design.imageName
        })
      });
      if (!response.ok) throw new Error(`Project save failed (${response.status}).`);
      const saved = await response.json() as { _id: string };
      this.savedDesigns = this.savedDesigns.map((item) => item.id === design.id ? { ...item, remoteId: saved._id } : item);
      localStorage.setItem('smart-paint-designs', JSON.stringify(this.savedDesigns));
    } catch {
      this.statusMessage = 'Design saved in this browser, but could not be synced to the API.';
    }
  }

  private async syncDeleteProject(remoteId: string): Promise<void> {
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(remoteId)}`, {
        method: 'DELETE',
        headers: this.authHeaders()
      });
      if (!response.ok && response.status !== 404) throw new Error(`Project delete failed (${response.status}).`);
    } catch {
      this.statusMessage = 'Project removed in this browser, but could not be synced to the API.';
    }
  }

  private authHeaders(): Record<string, string> {
    const token = sessionStorage.getItem('smart-paint-token');
    return token ? { Authorization: `Bearer ${token}` } : {};
  }
}
