# Weighing Scale Business Management System

A complete, colourful light-theme static web application built with **HTML5**, **CSS3**, **Vanilla JavaScript (ES6+ Modules)**, and **Supabase** for managing daily weighing scale sales, dealer purchases, monthly carry-forward inventory, customers, dealers, and Excel/PDF reports.

## Key Features

- **Direct Access (No Login Screen)**: Opens directly into the business dashboard for effortless daily use.
- **Connected to Supabase**: Configured in [js/config.js](js/config.js) with your Supabase project URL and publishable key (`weighing-scale-manager`).
- **Colourful Light-Theme UI**: Deep Maroon (`#641E2B`), Warm Orange (`#F28C28`), Golden Yellow (`#F5C542`), Cream (`#FFF1D6`), and soft pastel dashboard cards designed for effortless smartphone and desktop use.
- **Accurate Carry-Forward Inventory**: Automatically carries forward `Previous Month Closing Stock -> Current Month Opening Stock`, computes `Total Available = Opening + Purchased`, and `Closing Stock = Total Available - Sold`.
- **Negative-Stock Prevention in PostgreSQL**: Transactional RPC functions (`create_sale_tx`, `update_sale_tx`, `cancel_purchase_tx`, etc.) lock instrument rows in PostgreSQL and prevent overselling even under concurrent requests or historical edits.
- **Multi-Instrument Purchases & Sales**: Record multiple weighing scale models in a single purchase or sale, generate printable sales receipts, and track full audit logs.
- **Reports & Exports**: Monthly Reports with **All Data**, **Purchase Data**, and **Sales Data** tabs, SheetJS Excel export, jsPDF-AutoTable PDF reports, and clean print styles.

## Project Structure

```text
weighing-scale-manager/
├── index.html
├── login.html
├── supabase-setup.sql
├── README.md
├── assets/
│   └── logo.png
├── css/
│   ├── style.css
│   ├── dashboard.css
│   ├── forms.css
│   ├── tables.css
│   └── responsive.css
└── js/
    ├── config.js
    ├── supabase.js
    ├── auth.js
    ├── app.js
    ├── dashboard.js
    ├── instruments.js
    ├── purchases.js
    ├── sales.js
    ├── inventory.js
    ├── customers.js
    ├── dealers.js
    ├── reports.js
    ├── transactions.js
    ├── settings.js
    └── utilities.js
```

## Supabase Setup Instructions

1. **Create a Supabase Project**
   - Sign in at [supabase.com](https://supabase.com) and create a new project.

2. **Run the Database & Security Script**
   - Open your Supabase Dashboard -> **SQL Editor** -> **New Query**.
   - Copy the entire contents of `supabase-setup.sql` and click **Run**.
   - This creates all 13 tables, indexes, RLS policies, transactional RPC functions, audit logging, default shop types, and the 11 preloaded instruments.

3. **Create Your Business Login Account**
   - Go to **Authentication** -> **Users** -> **Add user** -> **Create new user**.
   - Enter your father's email and password (auto-confirm user).
   - A profile row in `public.profiles` is automatically created.

4. **Configure Frontend Credentials**
   - Open `js/config.js` and replace:
     - `YOUR_SUPABASE_PROJECT_URL` with your Project URL (`https://xxxxx.supabase.co`)
     - `YOUR_SUPABASE_PUBLISHABLE_KEY` with your `anon` / publishable key from **Project Settings -> API**.
   - **Never** put your `service_role` key or database password in frontend code.

5. **Deploy to Netlify or Vercel**
   - Upload or connect the `weighing-scale-manager/` folder directly as a static site (no build command needed).
