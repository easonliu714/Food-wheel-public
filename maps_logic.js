// ================== maps_logic.js ==================
// Version: 2026-CostOptimized (Cache + Anti-Query-Explosion)

const CONSERVATIVE_SPEEDS = {
    WALKING: 41.66,
    DRIVING: 416.66
};

// 快取設定：搜尋結果快取 24 小時 (單位：毫秒)
const SEARCH_CACHE_TTL = 24 * 60 * 60 * 1000;
const SEARCH_CACHE_KEY = 'food_wheel_search_cache_v1';

// 記錄上次解析的地址，避免重複呼叫 Geocoding API
window.lastGeocodedAddress = "";
// 精確路徑記憶體快取，避免重複呼叫 Distance Matrix API
window.distanceCache = {};

// 輔助函式：取得 Lat/Lng 數值 (相容 Google LatLng 物件與純物件)
function getLatLngNums(loc) {
    const lat = typeof loc.lat === 'function' ? loc.lat() : loc.lat;
    const lng = typeof loc.lng === 'function' ? loc.lng() : loc.lng;
    return { lat, lng };
}

// 輔助函式：產生搜尋快取 Key (座標四捨五入至小數點後 3 位，約 100m 內共用快取)
function buildSearchCacheKey(location, keywordsRaw, searchMode, priceLevel, maxTime, transportMode) {
    const { lat, lng } = getLatLngNums(location);
    const latKey = lat.toFixed(3);
    const lngKey = lng.toFixed(3);
    const kwKey = keywordsRaw.trim().split(/\s+/).sort().join('_');
    return `${latKey},${lngKey}|${kwKey}|${searchMode}|${priceLevel}|${maxTime}|${transportMode}`;
}

function getSearchCache(cacheKey) {
    try {
        const raw = localStorage.getItem(SEARCH_CACHE_KEY);
        if (!raw) return null;
        const cacheMap = JSON.parse(raw);
        const entry = cacheMap[cacheKey];
        if (!entry) return null;
        if (Date.now() - entry.timestamp > SEARCH_CACHE_TTL) {
            delete cacheMap[cacheKey];
            localStorage.setItem(SEARCH_CACHE_KEY, JSON.stringify(cacheMap));
            return null;
        }
        return entry.data;
    } catch (e) {
        return null;
    }
}

function setSearchCache(cacheKey, results) {
    try {
        const raw = localStorage.getItem(SEARCH_CACHE_KEY);
        let cacheMap = raw ? JSON.parse(raw) : {};
        
        // 僅保留精簡必要欄位，避免塞爆 localStorage
        const slimResults = results.map(p => {
            const loc = getLatLngNums(p.geometry.location);
            return {
                place_id: p.place_id,
                name: p.name,
                rating: p.rating,
                user_ratings_total: p.user_ratings_total,
                vicinity: p.vicinity,
                formatted_address: p.formatted_address,
                price_level: p.price_level,
                opening_hours: p.opening_hours ? { open_now: p.opening_hours.open_now } : undefined,
                geometry: { location: { lat: loc.lat, lng: loc.lng } }
            };
        });

        // 限制最多保留 15 組快取，避免超出空間
        const keys = Object.keys(cacheMap);
        if (keys.length >= 15) {
            keys.sort((a, b) => cacheMap[a].timestamp - cacheMap[b].timestamp);
            delete cacheMap[keys[0]];
        }

        cacheMap[cacheKey] = { timestamp: Date.now(), data: slimResults };
        localStorage.setItem(SEARCH_CACHE_KEY, JSON.stringify(cacheMap));
    } catch (e) {
        console.warn("無法寫入搜尋快取 (可能空間不足):", e);
    }
}

window.initLocation = function() {
    if (typeof google === 'undefined') { console.warn("Maps API not loaded"); return; }
    const addrInput = document.getElementById('currentAddress');
    if(addrInput) addrInput.value = "定位中...";

    if (!navigator.geolocation) return alert("瀏覽器不支援定位");

    navigator.geolocation.getCurrentPosition(
        (position) => {
            window.userCoordinates = { lat: position.coords.latitude, lng: position.coords.longitude };
            const geocoder = new google.maps.Geocoder();
            geocoder.geocode({ location: window.userCoordinates }, (results, status) => {
                if (status === "OK" && results[0]) {
                    const simplified = results[0].formatted_address.replace(/^\d+\s*/, '').replace(/^台灣/, '');
                    if(addrInput) addrInput.value = simplified;
                    window.lastGeocodedAddress = simplified;
                } else {
                    const coordStr = `${window.userCoordinates.lat.toFixed(5)}, ${window.userCoordinates.lng.toFixed(5)}`;
                    if(addrInput) addrInput.value = coordStr;
                    window.lastGeocodedAddress = coordStr;
                }
            });
        },
        (error) => { if(addrInput) { addrInput.value = ""; addrInput.placeholder = "無法定位，請手動輸入"; } },
        { enableHighAccuracy: true }
    );
};

window.handleSearch = function() {
    if (typeof google === 'undefined' || !google.maps) return alert("API 尚未載入");
    const addrInput = document.getElementById('currentAddress');
    const keywordsRaw = document.getElementById('keywordInput').value;
    const currentAddrStr = addrInput.value.trim();
    
    if (!currentAddrStr) return alert("請輸入地址");
    if (!keywordsRaw.trim()) return alert("請輸入關鍵字");

    window.resetGame(false); 
    const spinBtn = document.getElementById('spinBtn');
    if(spinBtn) { spinBtn.disabled = true; spinBtn.innerText = "資料載入中..."; }
    
    const searchBtn = document.querySelector('.search-btn');
    searchBtn.disabled = true;

    // [省錢優化] 若地址未變更且已有座標，直接跳過 Geocoding API
    if (window.userCoordinates && currentAddrStr === window.lastGeocodedAddress) {
        window.startSearch(window.userCoordinates, keywordsRaw);
        return;
    }

    searchBtn.innerText = "🔍 解析地址中...";
    const geocoder = new google.maps.Geocoder();
    geocoder.geocode({ address: currentAddrStr }, (results, status) => {
        if (status === "OK" && results[0]) {
            window.userCoordinates = results[0].geometry.location;
            
            const formattedAddress = results[0].formatted_address;
            const simplifiedAddress = formattedAddress.replace(/^\d+\s*/, '').replace(/^台灣/, '');
            
            addrInput.value = simplifiedAddress;
            window.lastGeocodedAddress = simplifiedAddress;
            
            const detailDisplay = document.getElementById('detailedAddressDisplay');
            if (detailDisplay) { 
                detailDisplay.style.display = 'block'; 
                detailDisplay.innerText = `🎯 已定位至：${formattedAddress}`; 
            }
            
            window.startSearch(window.userCoordinates, keywordsRaw);
        } else {
            alert("無法解析此地址");
            searchBtn.innerText = "🔄 開始搜尋店家";
            searchBtn.disabled = false;
        }
    });
};

window.startSearch = function(location, keywordsRaw) {
    const btn = document.querySelector('.search-btn');
    const priceLevel = parseInt(document.getElementById('priceLevel').value, 10);
    const transportMode = document.getElementById('transportMode').value;
    const maxTime = parseInt(document.getElementById('maxTime').value, 10);
    const searchMode = document.getElementById('searchMode').value;
    const userMaxCount = parseInt(document.getElementById('resultCount').value, 10) || 20;

    // [省錢優化] 1. 檢查本地快取
    const cacheKey = buildSearchCacheKey(location, keywordsRaw, searchMode, priceLevel, maxTime, transportMode);
    const cachedResults = getSearchCache(cacheKey);
    if (cachedResults && cachedResults.length > 0) {
        console.log("⚡ 命中本地快取，省下 Places API 呼叫！");
        window.processResults(location, cachedResults, true);
        return;
    }

    btn.innerText = "☁️ 搜尋周邊店家...";
    const service = new google.maps.places.PlacesService(document.createElement('div'));
    
    // [省錢優化] 2. 去除重複關鍵字，且不再額外附加合併字串查詢
    const searchQueries = [...new Set(keywordsRaw.trim().split(/\s+/).filter(k => k.length > 0))];
    
    // [省錢優化] 3. 依目標數量動態決定分頁數 (20 家以內只查 1 頁，大幅省額度)
    const maxPages = userMaxCount <= 20 ? 1 : 2;
    const searchSpeed = (transportMode === 'DRIVING') ? 666 : 66;
    const targetRadius = Math.max(500, maxTime * searchSpeed);

    let promises = [];
    searchQueries.forEach(keyword => {
        let request = { location: location, keyword: keyword };

        if (searchMode === 'nearby') {
            request.rankBy = google.maps.places.RankBy.DISTANCE;
        } else {
            // [省錢優化] 4. 熱門模式改為單次目標半徑查詢，移除每 5 分鐘遞增的迴圈爆炸
            request.radius = targetRadius;
            request.rankBy = google.maps.places.RankBy.PROMINENCE;
        }

        if (priceLevel !== -1) {
            if (priceLevel === 1) {
                request.maxPrice = 1;
            } else {
                request.minPrice = priceLevel;
                request.maxPrice = priceLevel;
            }
        }

        promises.push(window.fetchPlacesWithPagination(service, request, maxPages));
    });

    Promise.all(promises).then(resultsArray => {
        let combinedResults = [].concat(...resultsArray);
        if (combinedResults.length === 0) {
            alert("API 回傳 0 筆資料");
            btn.innerText = "🔄 開始搜尋店家";
            btn.disabled = false;
            return;
        }
        // 寫入快取
        setSearchCache(cacheKey, combinedResults);
        window.processResults(location, combinedResults, false);
    }).catch(err => {
        console.error(err);
        alert("搜尋錯誤: " + err);
        btn.innerText = "🔄 開始搜尋店家";
        btn.disabled = false;
    });
};

window.fetchPlacesWithPagination = function(service, request, maxPages = 1) {
    return new Promise((resolve) => {
        let allResults = [];
        let pageCount = 0;
        service.nearbySearch(request, (results, status, pagination) => {
            if ((status === google.maps.places.PlacesServiceStatus.OK || status === google.maps.places.PlacesServiceStatus.ZERO_RESULTS) && results) {
                allResults = allResults.concat(results);
                pageCount++;
                if (pagination && pagination.hasNextPage && pageCount < maxPages && allResults.length < (maxPages * 20)) {
                    setTimeout(() => { pagination.nextPage(); }, 2000);
                } else {
                    resolve(allResults);
                }
            } else {
                resolve(allResults);
            }
        });
    });
};

// 方案 B：本地計算直線距離與保守耗時
window.processResults = function(origin, results, isFromCache = false) {
    const btn = document.querySelector('.search-btn');
    const userMaxCount = parseInt(document.getElementById('resultCount').value, 10);
    const transportMode = document.getElementById('transportMode').value;
    const maxTime = parseInt(document.getElementById('maxTime').value, 10);
    const searchMode = document.getElementById('searchMode').value;
    const minRating = parseFloat(document.getElementById('minRating').value) || 0;
    const priceLevel = parseInt(document.getElementById('priceLevel').value, 10);

    const originLatLng = new google.maps.LatLng(getLatLngNums(origin));
    const uniqueIds = new Set();
    let filtered = [];

    const speedPerMin = (transportMode === 'DRIVING') ? CONSERVATIVE_SPEEDS.DRIVING : CONSERVATIVE_SPEEDS.WALKING;

    results.forEach(p => {
        if (!uniqueIds.has(p.place_id)) {
            uniqueIds.add(p.place_id);
            const locObj = new google.maps.LatLng(getLatLngNums(p.geometry.location));
            
            const distanceMeters = google.maps.geometry.spherical.computeDistanceBetween(originLatLng, locObj);
            const conservativeDurationMins = Math.ceil(distanceMeters / speedPerMin);

            const currentRating = p.rating || 0;
            if (currentRating < minRating) return;

            if (priceLevel !== -1 && p.price_level !== undefined) {
                if (priceLevel === 1) {
                    if (p.price_level > 1) return;
                } else {
                    if (p.price_level !== priceLevel) return;
                }
            }

            if (conservativeDurationMins <= maxTime) {
                p.geometryDistance = distanceMeters;
                p.conservativeDurationMins = conservativeDurationMins;
                p.displayDistanceText = (distanceMeters / 1000).toFixed(1) + " km";
                p.displayDurationText = conservativeDurationMins + " 分";
                filtered.push(p);
            }
        }
    });

    if (filtered.length === 0) {
        alert(`經計算後無符合條件的店家。\n(可能原因：距離過遠、評分低於 ${minRating}、價格不符或無資料)`);
        btn.innerText = "🔄 開始搜尋店家";
        btn.disabled = false;
        return;
    }

    if (searchMode === 'nearby') {
        filtered.sort((a, b) => a.geometryDistance - b.geometryDistance);
    }

    window.allSearchResults = filtered.slice(0, userMaxCount);
    window.eliminatedIds.clear(); 
    window.hitCounts = {};
    window.allSearchResults.forEach(p => window.hitCounts[p.place_id] = 0);

    if (typeof window.refreshWheelData === 'function') {
        window.refreshWheelData();
        const cacheTag = isFromCache ? " ⚡快取" : "";
        btn.innerText = `搜尋完成 (共 ${window.places.length} 間${cacheTag})`;
        btn.disabled = false;
    } else {
        console.error("Critical: refreshWheelData not found!");
        btn.disabled = false;
    }
};

// 取得單一店家的精確路徑 (含快取機制)
window.getDistances = function(origin, destinations, mode) {
    return new Promise((resolve, reject) => {
        const dest = destinations[0];
        const { lat, lng } = getLatLngNums(origin);
        const cacheKey = `${lat.toFixed(3)},${lng.toFixed(3)}|${dest.place_id}|${mode}`;

        if (window.distanceCache[cacheKey]) {
            const cached = window.distanceCache[cacheKey];
            dest.realDistanceText = cached.realDistanceText;
            dest.realDurationText = cached.realDurationText;
            dest.realDurationMins = cached.realDurationMins;
            return resolve([dest]);
        }

        const service = new google.maps.DistanceMatrixService();
        const destLocs = destinations.map(d => new google.maps.LatLng(getLatLngNums(d.geometry.location)));
        const originLatLng = new google.maps.LatLng({ lat, lng });

        service.getDistanceMatrix({
            origins: [originLatLng],
            destinations: destLocs,
            travelMode: google.maps.TravelMode[mode],
            unitSystem: google.maps.UnitSystem.METRIC,
        }, (response, status) => {
            if (status === 'OK') {
                const elements = response.rows[0].elements;
                const processed = [];
                for (let i = 0; i < destinations.length; i++) {
                    const el = elements[i];
                    if (el.status === 'OK') {
                        let p = destinations[i];
                        p.realDistanceText = el.distance.text;
                        p.realDurationText = el.duration.text;
                        p.realDurationMins = Math.ceil(el.duration.value / 60);
                        window.distanceCache[cacheKey] = {
                            realDistanceText: p.realDistanceText,
                            realDurationText: p.realDurationText,
                            realDurationMins: p.realDurationMins
                        };
                        processed.push(p);
                    }
                }
                resolve(processed);
            } else { 
                console.warn(`Distance Matrix Status: ${status}`);
                reject(status);
            }
        });
    });
};
