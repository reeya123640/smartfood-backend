// State management
let currentScreen = 'home';
let cameraStream = null;
let analysisData = null;
let activeScanner = null;
let scannerType = null;
let lastScannedCode = null;
let lastScanTime = 0;

// Scanner instances
let zxingScanner = null;
let quaggaActive = false;
let html5Scanner = null;

// Initialize app
document.addEventListener('DOMContentLoaded', () => {
    showScreen('home');
    checkProtocol();
});

// Check if running on file:// protocol
function checkProtocol() {
    if (window.location.protocol === 'file:') {
        showToast('⚠️ Camera blocked on file://. Please use http://localhost with a local server (VS Code Live Server, python -m http.server, or npx http-server)', 'error');
    }
}

// Screen management
function showScreen(screen) {
    const screens = ['home', 'scanner', 'loading', 'results'];
    screens.forEach(s => {
        const element = document.getElementById(`${s}-screen`);
        if (element) {
            element.classList.toggle('hidden', s !== screen);
        }
    });
    currentScreen = screen;
}

// Toast notifications
function showToast(message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    document.getElementById('toast-container').appendChild(toast);
    
    setTimeout(() => {
        toast.remove();
    }, 5000);
}

// Update scanner status display
function updateScannerStatus(scannerName) {
    const statusElement = document.getElementById('active-scanner');
    if (statusElement) {
        statusElement.textContent = scannerName;
        statusElement.style.color = 'hsl(var(--primary))';
    }
}

// Manual entry toggle
function toggleManualEntry() {
    const form = document.getElementById('manual-entry-form');
    const btn = document.getElementById('manual-entry-btn');
    const input = document.getElementById('barcode-input');
    
    if (form.classList.contains('hidden')) {
        form.classList.remove('hidden');
        btn.classList.add('hidden');
        input.value = '';
        input.focus();
    } else {
        form.classList.add('hidden');
        btn.classList.remove('hidden');
    }
}

// Manual submit handler
function handleManualSubmit(event) {
    event.preventDefault();
    const input = document.getElementById('barcode-input');
    const barcode = input.value.trim();
    
    if (barcode.length < 8) {
        showToast('Please enter a valid barcode (at least 8 digits)', 'error');
        return;
    }
    
    toggleManualEntry();
    fetchProductData(barcode);
}

// Barcode input filter (numbers only)
document.addEventListener('DOMContentLoaded', () => {
    const barcodeInput = document.getElementById('barcode-input');
    if (barcodeInput) {
        barcodeInput.addEventListener('input', (e) => {
            e.target.value = e.target.value.replace(/\D/g, '');
        });
    }
});

// Scanner functions
async function startScanner() {
    if (window.location.protocol === 'file:') {
        showToast('⚠️ Camera access requires a local web server. Please run with VS Code Live Server, python -m http.server, or npx http-server', 'error');
        return;
    }

    showScreen('scanner');
    updateScannerStatus('Requesting camera...');
    
    // Try native BarcodeDetector API first (best performance)
    if ('BarcodeDetector' in window) {
        try {
            const formats = await window.BarcodeDetector.getSupportedFormats();
            if (formats.length > 0) {
                await startNativeBarcodeDetector();
                return;
            }
        } catch (error) {
            console.log('BarcodeDetector not available, trying ZXing');
        }
    }
    
    // Try ZXing (primary library)
    if (typeof ZXing !== 'undefined') {
        try {
            await startZXingScanner();
            return;
        } catch (error) {
            console.error('ZXing failed:', error);
        }
    }
    
    // Try QuaggaJS (fallback for EAN/UPC)
    if (typeof Quagga !== 'undefined') {
        try {
            await startQuaggaScanner();
            return;
        } catch (error) {
            console.error('Quagga failed:', error);
        }
    }
    
    // Try html5-qrcode (last resort)
    if (typeof Html5Qrcode !== 'undefined') {
        try {
            await startHtml5Scanner();
            return;
        } catch (error) {
            console.error('Html5-qrcode failed:', error);
        }
    }
    
    showToast('No barcode scanner available. Please use manual entry.', 'error');
    closeScanner();
}

// Native BarcodeDetector API
async function startNativeBarcodeDetector() {
    try {
        scannerType = 'native';
        updateScannerStatus('BarcodeDetector API (Native)');
        
        const stream = await navigator.mediaDevices.getUserMedia({ 
            video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } 
        });
        cameraStream = stream;
        
        const video = document.createElement('video');
        video.id = 'native-video';
        video.autoplay = true;
        video.playsInline = true;
        video.style.width = '100%';
        video.style.height = '100%';
        video.style.objectFit = 'cover';
        
        const feed = document.getElementById('camera-feed');
        feed.innerHTML = '';
        feed.appendChild(video);
        video.srcObject = stream;
        
        const barcodeDetector = new window.BarcodeDetector({
            formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code']
        });
        
        const scanFrame = async () => {
            if (scannerType !== 'native') return;
            
            try {
                const barcodes = await barcodeDetector.detect(video);
                if (barcodes.length > 0) {
                    const code = barcodes[0].rawValue;
                    handleBarcodeDetected(code);
                }
            } catch (error) {
                console.error('Detection error:', error);
            }
            
            if (scannerType === 'native') {
                requestAnimationFrame(scanFrame);
            }
        };
        
        video.addEventListener('loadedmetadata', () => {
            scanFrame();
        });
        
    } catch (error) {
        console.error('Native BarcodeDetector error:', error);
        throw error;
    }
}

// ZXing Scanner
async function startZXingScanner() {
    try {
        scannerType = 'zxing';
        updateScannerStatus('ZXing (Multi-format)');
        
        const codeReader = new ZXing.BrowserMultiFormatReader();
        zxingScanner = codeReader;
        
        const videoDevices = await codeReader.listVideoInputDevices();
        const selectedDeviceId = videoDevices.find(device => 
            device.label.toLowerCase().includes('back') || 
            device.label.toLowerCase().includes('rear')
        )?.deviceId || videoDevices[0]?.deviceId;
        
        const feed = document.getElementById('camera-feed');
        feed.innerHTML = '<video id="zxing-video" style="width: 100%; height: 100%; object-fit: cover;"></video>';
        
        await codeReader.decodeFromVideoDevice(
            selectedDeviceId,
            'zxing-video',
            (result, error) => {
                if (result) {
                    handleBarcodeDetected(result.text);
                }
            }
        );
        
        const video = document.getElementById('zxing-video');
        if (video && video.srcObject) {
            cameraStream = video.srcObject;
        }
        
    } catch (error) {
        console.error('ZXing error:', error);
        throw error;
    }
}

// QuaggaJS Scanner
async function startQuaggaScanner() {
    return new Promise((resolve, reject) => {
        scannerType = 'quagga';
        updateScannerStatus('QuaggaJS (EAN/UPC)');
        
        const feed = document.getElementById('camera-feed');
        feed.innerHTML = '<div id="quagga-viewport" style="width: 100%; height: 100%;"><video style="width: 100%; height: 100%; object-fit: cover;"></video><canvas class="drawingBuffer" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%;"></canvas></div>';
        
        Quagga.init({
            inputStream: {
                name: "Live",
                type: "LiveStream",
                target: document.querySelector('#quagga-viewport'),
                constraints: {
                    facingMode: "environment",
                    width: { ideal: 1280 },
                    height: { ideal: 720 }
                }
            },
            decoder: {
                readers: [
                    "ean_reader",
                    "ean_8_reader",
                    "upc_reader",
                    "upc_e_reader",
                    "code_128_reader",
                    "code_39_reader",
                    "codabar_reader"
                ]
            },
            locate: true,
            locator: {
                patchSize: "medium",
                halfSample: true
            }
        }, (err) => {
            if (err) {
                console.error('Quagga init error:', err);
                reject(err);
                return;
            }
            
            Quagga.start();
            quaggaActive = true;
            
            // Store stream reference
            const video = document.querySelector('#quagga-viewport video');
            if (video && video.srcObject) {
                cameraStream = video.srcObject;
            }
            
            resolve();
        });
        
        Quagga.onDetected((data) => {
            if (data && data.codeResult && data.codeResult.code) {
                handleBarcodeDetected(data.codeResult.code);
            }
        });
    });
}

// Html5-qrcode Scanner
async function startHtml5Scanner() {
    try {
        scannerType = 'html5qr';
        updateScannerStatus('Html5-Qrcode (QR/Barcode)');
        
        const feed = document.getElementById('camera-feed');
        feed.innerHTML = '<div id="html5-reader" style="width: 100%; height: 100%;"></div>';
        
        html5Scanner = new Html5Qrcode("html5-reader");
        
        await html5Scanner.start(
            { facingMode: "environment" },
            {
                fps: 10,
                qrbox: { width: 300, height: 200 }
            },
            (decodedText) => {
                handleBarcodeDetected(decodedText);
            }
        );
        
    } catch (error) {
        console.error('Html5-qrcode error:', error);
        throw error;
    }
}

// Handle barcode detection
function handleBarcodeDetected(code) {
    const now = Date.now();
    
    // Prevent duplicate scans within 3 seconds
    if (code === lastScannedCode && now - lastScanTime < 3000) {
        return;
    }
    
    lastScannedCode = code;
    lastScanTime = now;
    
    console.log('Barcode detected:', code, 'Scanner:', scannerType);
    
    // Visual feedback
    const scanBox = document.querySelector('.scan-box');
    if (scanBox) {
        scanBox.style.borderColor = '#00ff00';
        scanBox.style.boxShadow = '0 0 0 9999px rgba(0, 255, 0, 0.2)';
        setTimeout(() => {
            scanBox.style.borderColor = 'hsl(var(--primary))';
            scanBox.style.boxShadow = '0 0 0 9999px rgba(0, 0, 0, 0.5)';
        }, 500);
    }
    
    // Close scanner and fetch product
    closeScanner();
    fetchProductData(code);
}

// Close scanner
function closeScanner() {
    // Stop native scanner
    if (scannerType === 'native' || scannerType === 'zxing') {
        scannerType = null;
    }
    
    // Stop ZXing
    if (zxingScanner) {
        try {
            zxingScanner.reset();
        } catch (e) {}
        zxingScanner = null;
    }
    
    // Stop Quagga
    if (quaggaActive) {
        try {
            Quagga.stop();
        } catch (e) {}
        quaggaActive = false;
    }
    
    // Stop Html5-qrcode
    if (html5Scanner) {
        try {
            html5Scanner.stop();
        } catch (e) {}
        html5Scanner = null;
    }
    
    // Stop camera stream
    if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
        cameraStream = null;
    }
    
    // Clear feed
    const feed = document.getElementById('camera-feed');
    if (feed) {
        feed.innerHTML = '';
    }
    
    showScreen('home');
}

function simulateScan() {
    closeScanner();
    // Example barcodes: 3017620422003 (Nutella), 5000159461122 (Coke)
    fetchProductData('3017620422003');
}

// API functions
async function fetchProductData(barcode) {
    showScreen('loading');
    
    try {
        // Fetch from OpenFoodFacts API (v0 endpoint as specified)
        const response = await fetch(`http://localhost:8081/api/product/${barcode}`);
        
        if (!response.ok) {
            throw new Error('Product not found');
        }
        
        const data = await response.json();
        
        if (data.status === 0) {
            throw new Error('Product not found in database');
        }
        
        const product = data.product;
        const nutriments = product.nutriments || {};
        
        // Calculate health score
        const healthScore = calculateHealthScore(product);
        
        // Prepare product data
        analysisData = {
            barcode,
            name: product.product_name || 'Unknown Product',
            brand: product.brands || 'Unknown Brand',
            image: product.image_url || product.image_front_url || '',
            healthScore,
            nutrition: {
                calories: Math.round(nutriments.energy_value || nutriments['energy-kcal_100g'] || 0),
                protein: Math.round(nutriments.proteins_100g || 0),
                carbs: Math.round(nutriments.carbohydrates_100g || 0),
                fat: Math.round(nutriments.fat_100g || 0),
                fiber: Math.round(nutriments.fiber_100g || 0),
                sugar: Math.round(nutriments.sugars_100g || 0),
            },
            ingredients: product.ingredients_text 
                ? product.ingredients_text.split(',').map(i => i.trim()).slice(0, 10)
                : [],
            allergens: product.allergens_tags 
                ? product.allergens_tags.map(a => a.replace('en:', '').replace(/-/g, ' '))
                : [],
        };
        
        displayResults();
        showToast('Product analyzed successfully!');
    } catch (error) {
        console.error('Error fetching product:', error);
        showToast('Product not found. Please try another barcode.', 'error');
        showScreen('home');
    }
}

function calculateHealthScore(product) {
    const nutriscoreGrade = product.nutriscore_grade?.toLowerCase();
    const scoreMap = { a: 90, b: 75, c: 60, d: 40, e: 25 };
    
    if (nutriscoreGrade && scoreMap[nutriscoreGrade]) {
        return scoreMap[nutriscoreGrade];
    }
    
    const nutritionScore = product.nutrition_grade_fr;
    if (nutritionScore && scoreMap[nutritionScore]) {
        return scoreMap[nutritionScore];
    }
    
    return 50;
}

// Display results
function displayResults() {
    const container = document.getElementById('results-content');
    const data = analysisData;
    
    const scoreBadge = getScoreBadge(data.healthScore);
    const scoreColor = getScoreColor(data.healthScore);
    
    let html = `
        <div class="results-container">
            <!-- Product Header -->
            <div class="card">
                <div class="product-header">
                    <div class="product-info">
                        <h2>${data.name}</h2>
                        <p class="product-brand">${data.brand}</p>
                        <p class="product-barcode">Barcode: ${data.barcode}</p>
                    </div>
                    ${data.image ? `<img src="${data.image}" alt="${data.name}" style="width: 80px; height: 80px; object-fit: cover; border-radius: 0.5rem; border: 2px solid hsl(var(--border));">` : `<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
                        <polyline points="3.27 6.96 12 12.01 20.73 6.96"/>
                        <line x1="12" y1="22.08" x2="12" y2="12"/>
                    </svg>`}
                </div>
                
                <div class="health-score">
                    <div class="score-header">
                        <span style="font-size: 0.875rem; font-weight: 500;">Health Score</span>
                        <span class="score-badge badge-${scoreBadge.class}">${scoreBadge.label}</span>
                    </div>
                    <div class="score-bar">
                        <div class="progress">
                            <div class="progress-fill" style="width: ${data.healthScore}%"></div>
                        </div>
                        <span class="score-value" style="color: ${scoreColor}">${data.healthScore}</span>
                    </div>
                </div>
            </div>
            
            <!-- Nutrition Facts -->
            <div class="card">
                <h3 class="section-title">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M12 2L2 7l10 5 10-5-10-5z"/>
                        <path d="M2 17l10 5 10-5M2 12l10 5 10-5"/>
                    </svg>
                    Nutrition Facts
                    <span style="font-size: 0.875rem; color: hsl(var(--muted-foreground)); font-weight: normal;">(per 100g)</span>
                </h3>
                
                <div class="nutrition-item" style="background: hsl(var(--accent) / 0.1); margin-bottom: 1rem;">
                    <div style="display: flex; justify-content: space-between; align-items: center;">
                        <div style="display: flex; align-items: center; gap: 0.75rem;">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>
                            </svg>
                            <span style="font-weight: 500;">Calories</span>
                        </div>
                        <span style="font-weight: bold;">${data.nutrition.calories} kcal</span>
                    </div>
                </div>
                
                <div class="nutrition-grid">
                    <div class="nutrition-item">
                        <div class="nutrition-label">Protein</div>
                        <div class="nutrition-value">${data.nutrition.protein}g</div>
                    </div>
                    <div class="nutrition-item">
                        <div class="nutrition-label">Carbs</div>
                        <div class="nutrition-value">${data.nutrition.carbs}g</div>
                    </div>
                    <div class="nutrition-item">
                        <div class="nutrition-label">Fat</div>
                        <div class="nutrition-value">${data.nutrition.fat}g</div>
                    </div>
                    <div class="nutrition-item">
                        <div class="nutrition-label">Fiber</div>
                        <div class="nutrition-value">${data.nutrition.fiber}g</div>
                    </div>
                </div>
                
                <div class="nutrition-item" style="background: hsl(var(--accent) / 0.1); border: 1px solid hsl(var(--accent) / 0.2); margin-top: 0.75rem;">
                    <div style="display: flex; justify-content: space-between; align-items: center;">
                        <div style="display: flex; align-items: center; gap: 0.75rem;">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/>
                            </svg>
                            <span style="font-weight: 500;">Sugar</span>
                        </div>
                        <span style="font-weight: bold;">${data.nutrition.sugar}g</span>
                    </div>
                </div>
            </div>
            
            <!-- Ingredients -->
            <div class="card">
                <h3 class="section-title">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
                    </svg>
                    Ingredients
                </h3>
                <p class="ingredients-text">
                    ${data.ingredients.length > 0 ? data.ingredients.join(', ') : 'No ingredient information available'}
                </p>
            </div>
    `;
    
    // Allergens
    if (data.allergens.length > 0) {
        html += `
            <div class="card allergen-card">
                <h3 class="allergen-title">⚠️ Allergen Information</h3>
                <div class="allergen-badges">
                    ${data.allergens.map(allergen => `<span class="allergen-badge">${allergen}</span>`).join('')}
                </div>
            </div>
        `;
    }
    
    html += '</div>';
    container.innerHTML = html;
    showScreen('results');
}

function getScoreBadge(score) {
    if (score >= 70) return { label: "Excellent", class: "excellent" };
    if (score >= 40) return { label: "Good", class: "good" };
    return { label: "Fair", class: "fair" };
}

function getScoreColor(score) {
    if (score >= 70) return "hsl(var(--primary))";
    if (score >= 40) return "hsl(var(--accent))";
    return "hsl(var(--destructive))";
}

function resetApp() {
    analysisData = null;
    showScreen('home');
}
