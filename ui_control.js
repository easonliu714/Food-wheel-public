// ================== ui_control.js : 介面控制與 API 驗證 ==================
// Version: 2026-BugFix-CacheSync
// 改動原因：
// 1. 移除 refreshWheelData() 中重複呼叫 initResultList() 的冗餘渲染。
// 2. 修正 validateGeminiKey() 與 testSelectedGeminiModel() 遇到遮罩字串 '●●●●●●●●' 時無法讀取已存金鑰的 Bug。
// 3. 於 resetApiKey() 同步清除新版搜尋快取 (food_wheel_search_cache_v1)。

// 狀態變數：商家列表排序狀態
window.storeSortState = { key: null, asc: true };

// 1. 基礎設定與教學
window.showGuide = function(platform) {
    const container = document.getElementById('guide-content');
    if(!container) return;
    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
    event.target.classList.add('active');
    
    const data = window.guideData[platform];
    if (!data) return;
    let html = `<h3>${data.title}</h3>`;
    data.steps.forEach(step => {
        let imgHtml = step.img ? `<div class="step-image-container"><img src="${step.img}" alt="Step Image"></div>` : '';
        html += `<div class="step-card"><div class="step-header"><div class="step-title">${step.title}</div></div>${imgHtml}<div class="step-content"><p>${step.desc}</p></div></div>`;
    });
    container.innerHTML = html;
};

// 主畫面連動關鍵字函式
window.updateKeywords = function() {
    const type = document.getElementById('mealType').value;
    const input = document.getElementById('keywordInput');
    if (window.activeKeywordDict && window.activeKeywordDict[type] !== undefined) {
        input.value = window.activeKeywordDict[type];
    }
};

// 2. 設定頁面邏輯
window.populateSetupKeywords = function() {
    if (!window.activeKeywordDict) return;
    const mapping = {'kw_breakfast':'breakfast','kw_lunch':'lunch','kw_afternoon_tea':'afternoon_tea','kw_dinner':'dinner','kw_late_night':'late_night','kw_noodles_rice':'noodles_rice','kw_western_steak':'western_steak','kw_dessert':'dessert','kw_all':'all'};
    for (const [id, key] of Object.entries(mapping)) {
        const input = document.getElementById(id);
        if (input && window.activeKeywordDict[key]) input.value = window.activeKeywordDict[key];
    }
};

window.populateSetupGeneralPrefs = function() {
    const prefsJson = localStorage.getItem('food_wheel_prefs');
    const savedMapKey = localStorage.getItem('food_wheel_api_key');
    const savedGeminiKey = localStorage.getItem('food_wheel_gemini_key');
    
    if (savedMapKey) document.getElementById('userApiKey').value = '●●●●●●●●';
    if (savedGeminiKey && document.getElementById('userGeminiKey')) {
        document.getElementById('userGeminiKey').value = '●●●●●●●●';
    }

    if (prefsJson) {
        try {
            const prefs = JSON.parse(prefsJson);
            const setVal = (id, val) => { const el = document.getElementById(id); if (el && val) el.value = val; };
            setVal('setupSearchMode', prefs.searchMode);
            setVal('setupMinRating', prefs.minRating);
            setVal('setupSpinMode', prefs.spinMode);
            setVal('setupTransport', prefs.transport);
            setVal('setupMaxTime', prefs.maxTime);
            setVal('setupPriceLevel', prefs.priceLevel);
            setVal('setupResultCount', prefs.resultCount);
            if(prefs.geminiModel) {
                const modelSelect = document.getElementById('geminiModelSelect');
                if(modelSelect) {
                    if(modelSelect.options.length <= 1) modelSelect.innerHTML = `<option value="${prefs.geminiModel}" selected>${prefs.geminiModel}</option>`;
                    else modelSelect.value = prefs.geminiModel;
                }
            }
        } catch (e) { console.error("Error reading prefs:", e); }
    }
};

// 3. API 驗證邏輯
window.validateAndSaveKey = function() {
    let inputKey = document.getElementById('userApiKey').value.trim();
    const savedKey = localStorage.getItem('food_wheel_api_key');
    
    if (inputKey === '●●●●●●●●') {
        if (savedKey) {
            inputKey = savedKey; 
        } else {
            return alert("請輸入有效的 API Key");
        }
    } else {
        if (!inputKey) return alert("請輸入 API Key");
    }

    const btn = document.querySelector('.start-btn');
    const originalText = btn.innerText;
    btn.innerText = "驗證中...";
    btn.disabled = true;

    const oldScript = document.getElementById('google-maps-script');
    if(oldScript) oldScript.remove();

    window.gm_authFailure = () => {
        alert("❌ 驗證失敗：Google 拒絕了此 Key。\n請檢查 Key 是否正確且已啟用 Billing。");
        btn.innerText = originalText;
        btn.disabled = false;
    };

    window.onMapsApiValidationSuccess = async () => {
        try {
            window.gm_authFailure = () => {}; 
            const geocoder = new google.maps.Geocoder();
            await new Promise((resolve, reject) => {
                geocoder.geocode({ 'address': 'Taipei' }, (results, status) => {
                    if (status === 'OK' || status === 'ZERO_RESULTS') resolve();
                    else reject(`Geocoding API 未啟用 (${status})`);
                });
            });
            alert("✅ 驗證成功！");
            window.saveAndStart(true, inputKey); 
        } catch (err) {
            alert(`⚠️ API Key 有效但權限不足：\n${err}\n請確保已啟用 Geocoding API 與 Places API。`);
        } finally {
            btn.innerText = originalText;
            btn.disabled = false;
            delete window.onMapsApiValidationSuccess;
        }
    };

    const script = document.createElement('script');
    script.id = 'google-maps-script-validator';
    script.src = `https://maps.googleapis.com/maps/api/js?key=${inputKey}&libraries=places,geometry&callback=onMapsApiValidationSuccess`;
    script.async = true;
    script.onerror = () => { alert("❌ 無法連線至 Google Maps。"); btn.disabled = false; };
    document.head.appendChild(script);
};

window.saveAndStart = function(skipLoad = false, validatedMapKey = null) {
    let mapKeyToSave = validatedMapKey;
    if (!mapKeyToSave) {
        const inputMapKey = document.getElementById('userApiKey').value.trim();
        if (inputMapKey === '●●●●●●●●') {
            mapKeyToSave = localStorage.getItem('food_wheel_api_key');
        } else {
            mapKeyToSave = inputMapKey;
        }
    }
    if (!mapKeyToSave) return alert("API Key 錯誤");

    const inputGeminiKey = document.getElementById('userGeminiKey') ? document.getElementById('userGeminiKey').value.trim() : "";
    if (inputGeminiKey) {
        if (inputGeminiKey !== '●●●●●●●●') {
            localStorage.setItem('food_wheel_gemini_key', inputGeminiKey);
        }
    }

    const getVal = (id) => document.getElementById(id)?.value || "";
    const userPrefs = {
        searchMode: getVal('setupSearchMode'),
        minRating: getVal('setupMinRating'),
        transport: getVal('setupTransport'),
        maxTime: getVal('setupMaxTime'),
        priceLevel: getVal('setupPriceLevel'),
        resultCount: getVal('setupResultCount'),
        spinMode: getVal('setupSpinMode'),
        geminiModel: getVal('geminiModelSelect')
    };

    const keywordMapping = {'kw_breakfast':'breakfast','kw_lunch':'lunch','kw_afternoon_tea':'afternoon_tea','kw_dinner':'dinner','kw_late_night':'late_night','kw_noodles_rice':'noodles_rice','kw_western_steak':'western_steak','kw_dessert':'dessert','kw_all':'all'};
    
    if (!window.activeKeywordDict) window.activeKeywordDict = {};

    for (const [id, key] of Object.entries(keywordMapping)) {
        const val = getVal(id);
        if (val) window.activeKeywordDict[key] = val;
    }
    localStorage.setItem('food_wheel_custom_keywords', JSON.stringify(window.activeKeywordDict));

    localStorage.setItem('food_wheel_api_key', mapKeyToSave);
    localStorage.setItem('food_wheel_prefs', JSON.stringify(userPrefs));
    
    if (skipLoad) window.initApp();
    else window.loadGoogleMapsScript(mapKeyToSave);
};

// 4. App 初始化與核心功能

window.loadGoogleMapsScript = function(key) {
    if (document.getElementById('google-maps-script')) return; 
    
    const script = document.createElement('script');
    script.id = 'google-maps-script';
    script.src = `https://maps.googleapis.com/maps/api/js?key=${key}&libraries=places,geometry&callback=initApp`;
    script.async = true;
    script.defer = true;
    script.onerror = () => {
        alert("Google Maps SDK 載入失敗，請檢查網路或 Key 是否正確。");
        document.getElementById('setup-screen').style.display = 'block';
        document.getElementById('app-screen').style.display = 'none';
    };
    document.head.appendChild(script);
};

window.initApp = function() {
    console.log("App Initializing...");
    document.getElementById('setup-screen').style.display = 'none';
    document.getElementById('app-screen').style.display = 'block';

    window.loadPreferencesToMainApp();

    const hour = new Date().getHours();
    let autoMealType = 'lunch'; 
    if (hour >= 5 && hour < 11) autoMealType = 'breakfast';
    else if (hour >= 11 && hour < 14) autoMealType = 'lunch';
    else if (hour >= 14 && hour < 17) autoMealType = 'afternoon_tea';
    else if (hour >= 17 && hour < 21) autoMealType = 'dinner';
    else autoMealType = 'late_night';

    const mealSelect = document.getElementById('mealType');
    if (mealSelect) {
        mealSelect.value = autoMealType;
        if (typeof window.updateKeywords === 'function') {
            window.updateKeywords(); 
        } else {
             const key = (window.activeKeywordDict && window.activeKeywordDict[autoMealType]) ? window.activeKeywordDict[autoMealType] : "";
             const kwInput = document.getElementById('keywordInput');
             if(kwInput) kwInput.value = key;
        }
    }

    if (typeof window.initLocation === 'function') window.initLocation();
    window.resetGame(true);
};

window.loadPreferencesToMainApp = function() {
    const prefsJson = localStorage.getItem('food_wheel_prefs');
    if (!prefsJson) return;
    try {
        const prefs = JSON.parse(prefsJson);
        const setVal = (id, val) => { const el = document.getElementById(id); if (el && val) el.value = val; };
        
        setVal('searchMode', prefs.searchMode);
        setVal('minRating', prefs.minRating);
        setVal('transportMode', prefs.transport);
        setVal('maxTime', prefs.maxTime);
        setVal('priceLevel', prefs.priceLevel);
        setVal('resultCount', prefs.resultCount);
        setVal('spinMode', prefs.spinMode);
    } catch (e) { console.warn("Sync prefs failed", e); }
};

window.editPreferences = function() {
    document.getElementById('app-screen').style.display = 'none';
    document.getElementById('setup-screen').style.display = 'block';
    window.populateSetupGeneralPrefs();
    window.populateSetupKeywords(); 
};

window.resetApiKey = function() {
    if(confirm("⚠️ 確定要重設金鑰嗎？\n這將會清除您儲存的 Google Maps Key、Gemini Key 與所有偏好設定。")) {
        localStorage.removeItem('food_wheel_api_key');
        localStorage.removeItem('food_wheel_prefs');
        localStorage.removeItem('food_wheel_gemini_key');
        localStorage.removeItem('food_wheel_user_ratings');
        localStorage.removeItem('food_wheel_menus'); 
        localStorage.removeItem('food_wheel_custom_keywords');
        // 改動原因：同步清除搜尋結果快取
        localStorage.removeItem('food_wheel_search_cache_v1');
        location.reload();
    }
};

window.resetGame = function(fullReset) {
    window.currentRotation = 0; 
    if(window.canvas) {
        window.canvas.style.transform = `rotate(0deg)`;
        window.canvas.style.transition = 'none'; 
    }
    
    const storeName = document.getElementById('storeName');
    if(storeName) storeName.innerText = "點擊輪盤開始抉擇";
    
    ['storeRating', 'storeAddress', 'storePhone', 'storeStatus', 'storeDistance', 'userPersonalRating'].forEach(id => {
        const el = document.getElementById(id);
        if(el) el.innerText = "";
    });
    
    ['navLink', 'webLink', 'menuPhotoLink', 'btnAiMenu', 'btnLike', 'btnDislike'].forEach(id => {
        const el = document.getElementById(id);
        if(el) el.style.display = 'none';
    });

    if(fullReset) {
        window.places = [];
        window.allSearchResults = [];
        window.eliminatedIds.clear();
        window.hitCounts = {};
        window.storeSortState = { key: null, asc: true }; // 重置排序
        if(window.ctx) window.ctx.clearRect(0, 0, 400, 400);
        window.enableSpinButton(0);
        
        const tbody = document.querySelector('#resultsTable tbody');
        if(tbody) tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:#999;">尚未搜尋...</td></tr>';
    }
};

window.enableSpinButton = function(count) {
    const spinBtn = document.getElementById('spinBtn');
    if(!spinBtn) return;
    if (count > 0) {
        spinBtn.disabled = false;
        spinBtn.style.opacity = "1";
        spinBtn.style.cursor = "pointer";
        spinBtn.innerText = "開始抽籤";
    } else {
        spinBtn.disabled = true;
        spinBtn.style.opacity = "0.5";
        spinBtn.style.cursor = "not-allowed";
        spinBtn.innerText = (window.allSearchResults.length > 0) ? "商家已全數濾除" : "請先搜尋店家";
    }
};

// [MODIFIED] 改動原因：移除重複呼叫 initResultList(window.places)，僅保留 filteredBase 渲染列表
window.refreshWheelData = function() {
    const filterDislikeEl = document.getElementById('filterDislike');
    const filterDislike = filterDislikeEl ? filterDislikeEl.checked : false;
    
    const boostLikeEl = document.getElementById('boostLike');
    const boostLike = boostLikeEl ? boostLikeEl.checked : false;

    const filterOpenEl = document.getElementById('filterOpen');
    const filterOpen = filterOpenEl ? filterOpenEl.checked : false;
    
    const filteredBase = window.allSearchResults.filter(p => {
        if (window.eliminatedIds.has(p.place_id)) return false;
        if (filterDislike && window.userRatings[p.place_id] === 'dislike') return false;
        
        if (filterOpen && p.opening_hours && p.opening_hours.open_now === false) {
            return false;
        }

        return true;
    });

    window.places = [];
    filteredBase.forEach(p => {
        window.places.push(p); 
        if (boostLike && window.userRatings[p.place_id] === 'like') {
            window.places.push(p); 
        }
    });

    const searchBtn = document.querySelector('.search-btn');
    if(searchBtn && !searchBtn.disabled && searchBtn.innerText.includes("搜尋完成")) {
        const uniqueCount = new Set(window.places.map(p => p.place_id)).size;
        searchBtn.innerText = `搜尋完成 (共 ${uniqueCount} 間)`;
    }

    window.initResultList(filteredBase);
    window.drawWheel();
    window.enableSpinButton(window.places.length);
};

window.drawWheel = function() {
    const numOptions = window.places.length;
    if(window.ctx) window.ctx.clearRect(0, 0, 400, 400);
    if (numOptions === 0) return;
    
    const arcSize = (2 * Math.PI) / numOptions;
    const startAngleOffset = -Math.PI / 2;

    window.places.forEach((place, i) => {
        const angle = startAngleOffset + (i * arcSize);
        if(window.ctx) {
            window.ctx.fillStyle = `hsl(${i * (360 / numOptions)}, 70%, 60%)`;
            window.ctx.beginPath();
            window.ctx.moveTo(200, 200);
            window.ctx.arc(200, 200, 200, angle, angle + arcSize);
            window.ctx.fill();
            window.ctx.stroke();

            window.ctx.save();
            window.ctx.translate(200, 200);
            window.ctx.rotate(angle + arcSize / 2);
            let fontSize = 16; if (numOptions > 20) fontSize = 12; if (numOptions > 30) fontSize = 10;
            window.ctx.fillStyle = "white"; window.ctx.font = `bold ${fontSize}px Arial`;
            let text = place.name; if (text.length > 8) text = text.substring(0, 7) + "..";
            window.ctx.fillText(text, 60, 5);
            window.ctx.restore();
        }
    });
};

window.initResultList = function(list) {
    const tbody = document.querySelector('#resultsTable tbody');
    const thead = document.querySelector('#resultsTable thead tr');
    if(!tbody) return;
    
    const getArrow = (key) => {
        if (window.storeSortState.key === key) {
            return window.storeSortState.asc ? '▲' : '▼';
        }
        return '<span style="color:#ddd; font-size:0.8em;">▼</span>';
    };

    if(thead) {
        thead.innerHTML = `
            <th onclick="window.sortStores('name')" style="cursor:pointer;">店名 ${getArrow('name')}</th>
            <th onclick="window.sortStores('rating')" style="cursor:pointer;">星評 ${getArrow('rating')}</th>
            <th onclick="window.sortStores('distance')" style="cursor:pointer;">直線/粗估 ${getArrow('distance')}</th>
            <th>菜單</th>
            <th onclick="window.sortStores('count')" style="cursor:pointer;">次數 ${getArrow('count')}</th>
        `;
    }

    tbody.innerHTML = ''; 
    if (list.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;">無資料</td></tr>';
        return;
    }

    let allMenus = {};
    try { allMenus = JSON.parse(localStorage.getItem('food_wheel_menus')) || {}; } catch(e) {}

    list.forEach(p => {
        const isEliminated = window.eliminatedIds.has(p.place_id);
        
        const tr = document.createElement('tr');
        tr.id = `row-${p.place_id}`; 
        if (isEliminated) tr.classList.add('eliminated'); 

        const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.name)}&query_place_id=${p.place_id}`;
        
        let nameHtml = `<a href="${mapUrl}" target="_blank" class="store-link" title="在 Google 地圖上查看">${p.name}</a>`;
        if (window.userRatings[p.place_id]) {
            if (window.userRatings[p.place_id] === 'like') {
                nameHtml = `<span class="personal-tag like">👍</span> ` + nameHtml;
            } else if (window.userRatings[p.place_id] === 'dislike') {
                nameHtml = `<span class="personal-tag dislike">💣</span> ` + nameHtml;
            }
        }
        
        let statusHtml = "";
        if (p.opening_hours) {
            if (p.opening_hours.open_now) {
                statusHtml = `<span style="color:#27ae60; font-size:0.8em; border:1px solid #27ae60; border-radius:3px; padding:1px 3px;">營業中</span>`;
            } else {
                statusHtml = `<span style="color:#c0392b; font-size:0.8em; border:1px solid #c0392b; border-radius:3px; padding:1px 3px;">休息中</span>`;
            }
        } else {
             statusHtml = `<span style="color:#999; font-size:0.8em;">時間未知</span>`;
        }

        const ratingText = p.rating ? `${p.rating} <span style="font-size:0.8em; color:#666;">(${p.user_ratings_total || 0})</span>` : "無評價";
        const distanceText = `${p.displayDistanceText} / ${p.displayDurationText}`;
        const menuData = allMenus[p.place_id];
        let menuHtml = `<span style="color:#ccc">-</span>`;
        if(menuData && menuData.length > 0) {
            menuHtml = `<a href="javascript:void(0)" onclick="openMenuFromList('${p.place_id}')" style="color:#e67e22; font-weight:bold; text-decoration:none;">📖 點餐</a>`;
        }

        tr.innerHTML = `<td>${nameHtml}<br>${statusHtml}</td><td>⭐ ${ratingText}</td><td>${distanceText}</td><td>${menuHtml}</td><td class="hit-count">${window.hitCounts[p.place_id] || 0}</td>`;
        tbody.appendChild(tr);
    });
};

window.sortStores = function(key) {
    if (window.storeSortState.key === key) {
        window.storeSortState.asc = !window.storeSortState.asc;
    } else {
        window.storeSortState.key = key;
        window.storeSortState.asc = true;
    }

    const parseDist = (str) => {
        if(!str) return 999999;
        let s = str.toLowerCase().trim();
        let val = parseFloat(s);
        if (s.includes('km')) val *= 1000;
        return val;
    };

    window.allSearchResults.sort((a, b) => {
        let valA, valB;
        if (key === 'rating') {
            valA = a.rating || 0; valB = b.rating || 0;
        } else if (key === 'name') {
            valA = a.name || ''; valB = b.name || '';
            return window.storeSortState.asc ? valA.localeCompare(valB) : valB.localeCompare(valA);
        } else if (key === 'distance') {
            valA = parseDist(a.displayDistanceText);
            valB = parseDist(b.displayDistanceText);
        } else if (key === 'count') {
            valA = window.hitCounts[a.place_id] || 0;
            valB = window.hitCounts[b.place_id] || 0;
        }
        
        return window.storeSortState.asc ? (valA - valB) : (valB - valA);
    });

    window.refreshWheelData();
};

window.openMenuFromList = function(placeId) {
    const place = window.allSearchResults.find(p => p.place_id === placeId);
    if(place) {
        window.currentStoreForMenu = place;
        window.openAiMenuSelector();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }
};

// [MODIFIED] 改動原因：支援讀取已儲存的遮罩金鑰 ('●●●●●●●●')
window.validateGeminiKey = async function() {
    let key = document.getElementById('userGeminiKey').value.trim();
    if (key === '●●●●●●●●') {
        key = localStorage.getItem('food_wheel_gemini_key') || '';
    }
    if (!key) return alert("請輸入 Gemini API Key");
    
    const btn = document.getElementById('btnValidateGemini');
    const orgText = btn.innerText;
    btn.innerText = "⏳ 載入中...";
    btn.disabled = true;

    try {
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${key}`);
        const data = await response.json();
        
        if(data.models) {
            alert("✅ Gemini Key 驗證成功！\n模型清單已更新。");
            localStorage.setItem('food_wheel_gemini_key', key);
            
            const select = document.getElementById('geminiModelSelect');
            select.innerHTML = '';
            
            data.models.forEach(m => {
                const name = m.name.replace('models/', '');
                if(name.toLowerCase().includes('gemini')) {
                    const opt = document.createElement('option');
                    opt.value = name;
                    opt.innerText = `${name} (${m.displayName || ''})`;
                    if(name === 'gemini-1.5-flash') opt.selected = true;
                    select.appendChild(opt);
                }
            });
            if (select.options.length === 0) select.innerHTML = '<option value="gemini-1.5-flash">Gemini 1.5 Flash (Default)</option>';
        } else {
            throw new Error(data.error?.message || "無法取得模型列表");
        }
    } catch(e) {
        console.error(e);
        alert("❌ 驗證失敗：請檢查 Key 是否正確。\n" + e.message);
    } finally {
        btn.innerText = orgText;
        btn.disabled = false;
    }
};

// [MODIFIED] 改動原因：支援讀取已儲存的遮罩金鑰 ('●●●●●●●●')
window.testSelectedGeminiModel = async function() {
    let key = document.getElementById('userGeminiKey').value.trim();
    if (key === '●●●●●●●●') {
        key = localStorage.getItem('food_wheel_gemini_key') || '';
    }
    const model = document.getElementById('geminiModelSelect').value;
    if (!key || !model) return alert("請先輸入 Key 並載入模型");
    alert(`正在測試 ${model} ...`);
    try {
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ contents: [{ parts: [{ text: "Hello, just reply 'OK'" }] }] })
        });
        const data = await response.json();
        if(data.candidates) alert("⚡ 測試成功！API 運作正常。");
        else alert("測試失敗：" + JSON.stringify(data));
    } catch(e) {
        alert("測試連線錯誤：" + e.message);
    }
};
