# Molitvapamyaty.ru Website Scraper

This tool downloads your website from `edit.molitvapamyaty.ru` (Readymag) and prepares it for self-hosting on your own server.

## What it does

1. Downloads all pages, images, CSS, JavaScript, and other assets
2. Replaces all references from `edit.molitvapamyaty.ru` to `molitvapamyaty.ru`
3. Saves everything in a structure ready for nginx hosting

## Prerequisites

- Node.js (version 14 or higher)
- npm

## Installation

```bash
npm install
```

## Usage

### Basic scraping:

```bash
npm run scrape
```

### Verbose output (for debugging):

```bash
npm run scrape:verbose
```

The scraper will:

- Download the website to the `./output` directory
- Use Puppeteer to render JavaScript content
- Replace all domain references automatically

## Deployment to Server

### 1. Transfer files to your server

```bash
# From your local machine
scp -r output/* your-server:/var/www/molitvapamyaty.ru/
```

Or use rsync for better efficiency:

```bash
rsync -avz --progress output/ your-server:/var/www/molitvapamyaty.ru/
```

### 2. Configure nginx

Create or edit `/etc/nginx/sites-available/molitvapamyaty.ru`:

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name molitvapamyaty.ru www.molitvapamyaty.ru;

    root /var/www/molitvapamyaty.ru;
    index index.html;

    # Logging
    access_log /var/log/nginx/molitvapamyaty.ru-access.log;
    error_log /var/log/nginx/molitvapamyaty.ru-error.log;

    # Main location
    location / {
        try_files $uri $uri/ $uri.html =404;
    }

    # Gzip compression
    gzip on;
    gzip_vary on;
    gzip_min_length 1024;
    gzip_types text/plain text/css application/json application/javascript text/xml application/xml application/xml+rss text/javascript image/svg+xml;

    # Cache static assets
    location ~* \.(jpg|jpeg|png|gif|ico|css|js|svg|woff|woff2|ttf|eot|webp)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    # Security headers
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
}
```

### 3. Enable the site and reload nginx

```bash
# Enable the site
sudo ln -s /etc/nginx/sites-available/molitvapamyaty.ru /etc/nginx/sites-enabled/

# Test configuration
sudo nginx -t

# Reload nginx
sudo systemctl reload nginx
```

### 4. (Recommended) Set up HTTPS with Let's Encrypt

```bash
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d molitvapamyaty.ru -d www.molitvapamyaty.ru
```

## Updating the Site

If you update content on Readymag:

1. Run the scraper again: `npm run scrape`
2. Transfer updated files to your server
3. Clear browser cache or use cache-busting

## Troubleshooting

### Scraping fails

- Check that `edit.molitvapamyaty.ru` is accessible
- Try running with verbose output: `npm run scrape:verbose`
- Check your internet connection

### Missing resources

- The scraper follows links recursively
- Check if Readymag loads content dynamically via JavaScript
- You may need to adjust the `scrollToBottom.timeout` in scraper.js

### Site doesn't look right

- Check browser console for 404 errors
- Verify all assets were downloaded
- Check nginx error logs: `sudo tail -f /var/log/nginx/molitvapamyaty.ru-error.log`

## Notes

- The scraper uses Puppeteer (headless Chrome) to handle JavaScript-heavy sites
- Downloads are concurrent but limited to 5 at a time to avoid overwhelming the server
- All domain references are automatically replaced during the scraping process

## License

MIT
