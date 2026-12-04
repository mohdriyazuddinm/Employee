# Employee Directory & Onboarding Portal

A full-stack **Employee Directory & Onboarding Portal** built strictly in **JavaScript (ES6+)** using **React.js (Vite)**, **PrimeReact + PrimeFlex + PrimeIcons** (`lara-light-indigo`), **Express.js** (Vercel Serverless ready), **Prisma ORM (MongoDB)**, **AWS S3**, and **Resend**.

---

## Features

- **Dashboard & KPI Summary**: Live metrics for Total Employees, Active Departments, New Joiners (This Month), and Latest Hire.
- **Dual Directory Views**: Switch seamlessly between an interactive **PrimeReact DataTable** (search, department filter, sorting, pagination) and a **PrimeReact Card Grid**.
- **Employee Onboarding & CRUD**: Create, update, and delete employees protected by `ConfirmDialog`, with instant `Toast` notifications and `Skeleton` loaders.
- **AWS S3 Cloud Photo Storage**: Uploads `.jpg`, `.jpeg`, `.png`, and `.webp` profile photos (max 5MB) via `multer.memoryStorage()` to S3 and automatically deletes old photos on replacement or employee deletion.
- **Resend Welcome Emails**: Sends a styled HTML onboarding welcome email upon employee creation without blocking DB persistence if delivery fails.

---

## 1. Local Setup

```bash
cd Employee
npm install
cp .env.example .env
npx prisma generate
npx prisma db push
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:5002/api/employees`

---

## 2. Environment Variables (`.env`)

```env
# MongoDB Connection
DATABASE_URL="mongodb+srv://<username>:<password>@cluster.mongodb.net/employee_db?retryWrites=true&w=majority"

# AWS S3 Configuration
AWS_REGION="ap-south-1"
AWS_ACCESS_KEY_ID="your_aws_access_key"
AWS_SECRET_ACCESS_KEY="your_aws_secret_key"
AWS_S3_BUCKET_NAME="your-employee-photos-bucket"

# Resend Email Service
RESEND_API_KEY="re_your_resend_api_key"
RESEND_FROM_EMAIL="onboarding@yourdomain.com"
```

---

## 3. AWS S3 Bucket Policy & CORS Setup

To allow the browser to render uploaded employee profile photos via their S3 URLs (`https://<bucket>.s3.<region>.amazonaws.com/employees/...`):

1. In the **AWS S3 Console**, create a bucket (e.g., `your-employee-photos-bucket`) in your chosen region (e.g., `ap-south-1`).
2. Under **Permissions → Block public access**, uncheck *"Block public access to buckets and objects granted through new public bucket or access point policies"* if serving public image URLs.
3. Add the following **Bucket Policy** (replace `your-employee-photos-bucket` with your bucket name):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "PublicReadEmployeePhotos",
      "Effect": "Allow",
      "Principal": "*",
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::your-employee-photos-bucket/employees/*"
    }
  ]
}
```

4. Attach an IAM User policy with `s3:PutObject` and `s3:DeleteObject` permissions on `arn:aws:s3:::your-employee-photos-bucket/employees/*` and place its keys in `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`.

---

## 4. Vercel Deployment Steps

1. Push the `Employee` directory to a GitHub repository.
2. Import the repository in **Vercel** (`vercel.com/new`).
3. Keep the **Framework Preset** as **Vite** (already configured in `vercel.json` and `package.json` with `"postinstall": "prisma generate"`).
4. Add all environment variables from `.env.example` in **Project Settings → Environment Variables**.
5. Click **Deploy**. Vercel will:
   - Run `npm install` + `prisma generate`
   - Build the PrimeReact frontend into `dist/`
   - Expose `/api/employees` and `/api/health` via `api/index.js` using `multer.memoryStorage()` (zero local disk writes).
