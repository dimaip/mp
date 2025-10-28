const puppeteer = require("puppeteer");
const axios = require("axios");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");
const crypto = require("crypto");

const SOURCE_DOMAIN = "molitvapamyaty.ru";
const TARGET_DOMAIN = "molitvapamyaty.ru";
const OUTPUT_DIR = "./output";
const START_URL = `https://${SOURCE_DOMAIN}`;

// Track downloaded URLs to avoid duplicates
const downloadedUrls = new Map(); // URL -> local path

// Ensure directory exists
function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

// Generate local path for a URL
function getLocalPath(url) {
  try {
    const urlObj = new URL(url);
    let pathname = urlObj.pathname;

    // For query strings, create a hash to avoid long filenames
    if (urlObj.search) {
      const hash = crypto
        .createHash("md5")
        .update(url)
        .digest("hex")
        .substring(0, 8);
      const ext = path.extname(pathname) || ".dat";
      pathname = pathname.replace(/[?#].*$/, "") + "-" + hash + ext;
    }

    // Remove leading slash
    if (pathname.startsWith("/")) {
      pathname = pathname.substring(1);
    }

    // If empty, use index.html
    if (!pathname) {
      pathname = "index.html";
    }

    // If it's from the source domain, keep it at root level
    // Otherwise, organize by domain subdirectory
    if (urlObj.hostname === SOURCE_DOMAIN) {
      return pathname;
    } else {
      const domain = urlObj.hostname.replace(/[^a-z0-9]/gi, "_");
      return path.join(domain, pathname);
    }
  } catch (e) {
    return null;
  }
}

// Download a resource
async function downloadResource(url) {
  if (downloadedUrls.has(url)) {
    return downloadedUrls.get(url);
  }

  const localPath = getLocalPath(url);
  if (!localPath) {
    console.log(`  ⏭️  Skipping invalid URL: ${url}`);
    return null;
  }

  const outputPath = path.join(OUTPUT_DIR, localPath);

  try {
    console.log(`  ⬇️  Downloading: ${url}`);

    const response = await axios.get(url, {
      responseType: "arraybuffer",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
      },
      timeout: 30000,
      maxRedirects: 5,
    });

    // Ensure directory exists
    ensureDir(path.dirname(outputPath));

    // Write file
    fs.writeFileSync(outputPath, response.data);
    downloadedUrls.set(url, localPath);

    console.log(`  ✓ Saved to: ${localPath}`);
    return localPath;
  } catch (error) {
    console.error(`  ✗ Failed to download ${url}:`, error.message);
    return null;
  }
}

// Replace URLs in HTML/CSS/JS content
function replaceUrls(content, contentType) {
  if (!content || typeof content !== "string") return content;

  let result = content;

  // Replace each downloaded URL with its local path
  for (const [originalUrl, localPath] of downloadedUrls.entries()) {
    // Convert local path to web path (forward slashes)
    const webPath = "/" + localPath.replace(/\\/g, "/");

    // Replace various URL formats
    result = result.replace(
      new RegExp(escapeRegExp(originalUrl), "g"),
      webPath
    );

    // Also try without protocol
    const urlWithoutProtocol = originalUrl.replace(/^https?:/, "");
    result = result.replace(
      new RegExp(escapeRegExp(urlWithoutProtocol), "g"),
      webPath
    );
  }

  return result;
}

// Escape special regex characters
function escapeRegExp(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Extract all URLs from HTML
async function extractAllUrls(page) {
  return await page.evaluate(() => {
    const urls = new Set();

    // Images
    document.querySelectorAll("img[src]").forEach((img) => {
      if (img.src) urls.add(img.src);
    });

    document.querySelectorAll("img[srcset]").forEach((img) => {
      if (img.srcset) {
        img.srcset.split(",").forEach((part) => {
          const url = part.trim().split(/\s+/)[0];
          if (url) urls.add(url);
        });
      }
    });

    // CSS
    document
      .querySelectorAll(
        'link[rel="stylesheet"], link[rel="preload"][as="style"]'
      )
      .forEach((link) => {
        if (link.href) urls.add(link.href);
      });

    // Scripts
    document.querySelectorAll("script[src]").forEach((script) => {
      if (script.src) urls.add(script.src);
    });

    // Videos
    document
      .querySelectorAll("video source[src], video[src]")
      .forEach((video) => {
        if (video.src) urls.add(video.src);
      });

    // Audio
    document
      .querySelectorAll("audio source[src], audio[src]")
      .forEach((audio) => {
        if (audio.src) urls.add(audio.src);
      });

    // Icons
    document
      .querySelectorAll(
        'link[rel="icon"], link[rel="apple-touch-icon"], link[rel="apple-touch-icon-precomposed"]'
      )
      .forEach((link) => {
        if (link.href) urls.add(link.href);
      });

    // Background images and other CSS urls
    const elements = document.querySelectorAll("*");
    elements.forEach((el) => {
      const style = window.getComputedStyle(el);
      if (style.backgroundImage && style.backgroundImage !== "none") {
        const matches = style.backgroundImage.match(
          /url\(['"]?([^'"()]+)['"]?\)/g
        );
        if (matches) {
          matches.forEach((match) => {
            const url = match.match(/url\(['"]?([^'"()]+)['"]?\)/)[1];
            if (url && !url.startsWith("data:")) urls.add(url);
          });
        }
      }
    });

    return Array.from(urls);
  });
}

// Main scraping function
async function scrapeSite() {
  console.log(`🚀 Starting scraper for https://${SOURCE_DOMAIN}`);
  console.log(`📁 Output directory: ${OUTPUT_DIR}`);
  console.log(`🔄 Domain replacement: ${SOURCE_DOMAIN} → ${TARGET_DOMAIN}`);
  console.log("\n⏳ Launching browser...\n");

  const browser = await puppeteer.launch({
    headless: "new",
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  try {
    const page = await browser.newPage();

    // Set viewport
    await page.setViewport({ width: 1920, height: 1080 });

    // Set user agent
    await page.setUserAgent(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    );

    console.log(`📥 Loading page: ${START_URL}`);

    // Navigate to page
    await page.goto(START_URL, {
      waitUntil: "networkidle0",
      timeout: 60000,
    });

    // Wait for page to fully render
    await page.waitForTimeout(3000);

    // Scroll to load lazy content
    console.log("📜 Scrolling to load lazy content...");
    await autoScroll(page);

    // Wait a bit more after scrolling
    await page.waitForTimeout(2000);

    console.log("\n📦 Extracting resource URLs...\n");

    // Extract all URLs
    const urls = await extractAllUrls(page);
    console.log(`Found ${urls.length} resources to download\n`);

    // Download all resources
    for (const url of urls) {
      await downloadResource(url);
    }

    // Get the HTML content
    let html = await page.content();

    console.log("\n🔄 Replacing URLs in HTML...\n");

    // Replace URLs in HTML
    html = replaceUrls(html, "text/html");

    // Save the main HTML file
    const indexPath = path.join(OUTPUT_DIR, "index.html");
    ensureDir(OUTPUT_DIR);
    fs.writeFileSync(indexPath, html);
    console.log(`✓ Saved main page: ${indexPath}`);

    // Process CSS files to replace URLs in them
    console.log("\n🔄 Processing CSS files...\n");
    for (const [url, localPath] of downloadedUrls.entries()) {
      if (url.includes(".css") || localPath.endsWith(".css")) {
        const fullPath = path.join(OUTPUT_DIR, localPath);
        if (fs.existsSync(fullPath)) {
          let cssContent = fs.readFileSync(fullPath, "utf8");
          cssContent = replaceUrls(cssContent, "text/css");
          fs.writeFileSync(fullPath, cssContent);
          console.log(`  ✓ Processed: ${localPath}`);
        }
      }
    }

    console.log("\n✅ Scraping completed successfully!");
    console.log(`\n📊 Total files downloaded: ${downloadedUrls.size + 1}`);
    console.log("\n📝 Next steps:");
    console.log("1. Review the files in the output directory");
    console.log("2. Copy the contents to your nginx web root");
    console.log("3. Configure nginx to serve the files");
    console.log("\n🔧 Example nginx configuration:");
    console.log(`
server {
    listen 80;
    server_name ${TARGET_DOMAIN};
    root /var/www/${TARGET_DOMAIN};
    index index.html;

    location / {
        try_files $uri $uri/ =404;
    }

    # Gzip compression
    gzip on;
    gzip_types text/plain text/css application/json application/javascript text/xml application/xml application/xml+rss text/javascript image/svg+xml;

    # Cache static assets
    location ~* \\.(jpg|jpeg|png|gif|ico|css|js|svg|woff|woff2|ttf|eot|webp)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }
}
    `);
  } catch (error) {
    console.error("\n❌ Scraping failed:", error);
    throw error;
  } finally {
    await browser.close();
  }
}

// Auto scroll function
async function autoScroll(page) {
  await page.evaluate(async () => {
    await new Promise((resolve) => {
      let totalHeight = 0;
      const distance = 100;
      const timer = setInterval(() => {
        const scrollHeight = document.body.scrollHeight;
        window.scrollBy(0, distance);
        totalHeight += distance;

        if (totalHeight >= scrollHeight) {
          clearInterval(timer);
          resolve();
        }
      }, 100);
    });
  });
}

// Run the scraper
scrapeSite().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
