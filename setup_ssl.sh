#!/bin/bash
set -x

# 1. Update docker-compose to free up port 80 (change web to 8080)
cd /root/chennai-finance
sed -i 's/"80:80"/"8080:80"/g' docker-compose.yml
docker compose up -d

# 2. Update .env to use the new HTTPS domain
sed -i 's|http://148.230.66.82:4000/api/v1|https://finance.advantixagi.com/api/v1|g' /root/chennai-finance/.env
sed -i 's|http://148.230.66.82|https://finance.advantixagi.com|g' /root/chennai-finance/.env

# 3. Rebuild frontend with the new HTTPS URL
docker compose up -d --build web

# 4. Install Nginx & Certbot
apt-get update
apt-get install -y nginx certbot python3-certbot-nginx

# 5. Create Nginx Configuration
cat > /etc/nginx/sites-available/chennai-finance << 'EOF'
server {
    listen 80;
    server_name finance.advantixagi.com;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $http_host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:4000;
        proxy_set_header Host $http_host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
EOF

# 6. Enable site and restart Nginx
ln -sf /etc/nginx/sites-available/chennai-finance /etc/nginx/sites-enabled/
rm -f /etc/nginx/sites-enabled/default
systemctl restart nginx

# 7. Apply SSL Certificate using Certbot
certbot --nginx -d finance.advantixagi.com --non-interactive --agree-tos -m admin@advantixagi.com --redirect
