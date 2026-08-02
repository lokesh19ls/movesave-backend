#!/bin/bash

# Build and package Move & Save Backend for AWS Elastic Beanstalk

set -e

echo "🚀 Building Move & Save Backend for AWS Elastic Beanstalk..."

# Clean previous builds
echo "📦 Cleaning previous builds..."
rm -rf deploy
rm -f movesave-backend-deploy.zip

# Build TypeScript
echo "🔨 Building TypeScript..."
npm run build

# Create deploy directory
echo "📁 Creating deploy directory..."
mkdir -p deploy

# Copy necessary files
echo "📋 Copying files..."
cp package.json deploy/
cp package-lock.json deploy/ 2>/dev/null || true

# Prisma (schema - migrations if any)
cp -r prisma deploy/

# Compiled JavaScript
cp -r dist deploy/
rm -rf deploy/dist/__tests__ 2>/dev/null || true

# Create .ebextensions for EB configuration
mkdir -p deploy/.ebextensions
cat > deploy/.ebextensions/01-node.config << 'EOF'
option_settings:
  aws:elasticbeanstalk:application:environment:
    NODE_ENV: production
    API_PUBLIC_URL: http://movesave2.eu-north-1.elasticbeanstalk.com
EOF

# Platform hook for Prisma migrations (runs on app deploy)
mkdir -p deploy/.platform/hooks/predeploy
cat > deploy/.platform/hooks/predeploy/01_prisma_migrate.sh << 'EOF'
#!/bin/bash
APP_DIR=$(/opt/elasticbeanstalk/bin/get-config container -k app_staging_dir 2>/dev/null) || APP_DIR="/var/app/staging"
cd "$APP_DIR" 2>/dev/null || cd /var/app/ondeck 2>/dev/null || cd "$(dirname "$0")/../../.." || true
if [ -f package.json ] && [ -d node_modules ] && [ -d prisma ]; then
  npx prisma db push --accept-data-loss || true
  npx prisma db seed || true
fi
EOF
chmod +x deploy/.platform/hooks/predeploy/01_prisma_migrate.sh

# Config hook: runs when env vars change (e.g. DATABASE_URL) - postgres may be empty, needs db push
mkdir -p deploy/.platform/confighooks/postdeploy
cat > deploy/.platform/confighooks/postdeploy/01_prisma_migrate.sh << 'EOF'
#!/bin/bash
cd /var/app/current
if [ -f package.json ] && [ -d node_modules ] && [ -d prisma ]; then
  npx prisma db push --accept-data-loss || true
  npx prisma db seed || true
fi
EOF
chmod +x deploy/.platform/confighooks/postdeploy/01_prisma_migrate.sh

# Procfile for EB
echo "web: node dist/index.js" > deploy/Procfile

# .npmrc for production install
echo "production=true" > deploy/.npmrc

# .ebignore - exclude from zip
cat > deploy/.ebignore << 'EOF'
node_modules/
src/
__tests__/
*.md
docs/
*.log
.env
.env.*
.git/
.gitignore
*.sh
coverage/
.jest/
tsconfig.json
jest.config.js
EOF

# Create zip
echo "📦 Creating zip file..."
cd deploy
zip -r ../movesave-backend-deploy.zip . -x "*.DS_Store" "*.git*"
cd ..

echo "✅ Deployment package created: movesave-backend-deploy.zip"
echo "📊 Package size: $(du -h movesave-backend-deploy.zip | cut -f1)"
echo ""
echo "🎯 Next steps:"
echo "1. Upload movesave-backend-deploy.zip to AWS Elastic Beanstalk"
echo "2. Set environment variables in EB Console → Configuration → Software → Environment properties:"
echo "   - DATABASE_URL         (your RDS connection string)"
echo "   - JWT_SECRET          (secure random string for production)"
echo "   - JWT_EXPIRES_IN      (optional, default 604800)"
echo "   - ONESIGNAL_APP_ID    (optional, for push notifications)"
echo "   - ONESIGNAL_REST_API_KEY (optional, for push notifications)"
echo "   - GEMINI_API_KEY        (optional, for AI Coach)"
echo "   - GEMINI_MODEL          (optional, default gemini-2.5-flash-lite)"
echo "   - MSG91_AUTH_KEY         (server: verifyAccessToken after Flutter SDK)"
echo "   - MSG91_WIDGET_ID        (Flutter SDK only, not server SMS)"
echo "   - MSG91_AUTH_TOKEN       (Flutter SDK only)"
echo "   - ADMIN_EMAIL           (default admin login email)"
echo "   - ADMIN_PASSWORD        (default admin login password)"
echo "   - API_PUBLIC_URL        (optional, for absolute avatar URLs)"
echo "3. DATABASE_URL must use 'postgres' db: .../postgres?schema=public&sslmode=require"
echo "4. db:push and db:seed run automatically on each deploy (from EB instance)"
