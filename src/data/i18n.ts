import type { Language, NavSection } from "../types.ts";

export interface TranslationPack {
  appTitle: string;
  nav: Record<NavSection, string>;
  topBar: {
    project: string;
    noDataset: string;
    noModel: string;
    searchPlaceholder: string;
    notifications: string;
    clearAll: string;
    themeToggle: string;
    newProject: string;
  };
  dashboard: {
    title: string;
    subtitle: string;
    totalDatasets: string;
    trainedModels: string;
    experiments: string;
    lessonsCompleted: string;
    quickActions: string;
    importDataset: string;
    createProject: string;
    startTraining: string;
    openLearning: string;
    recentProjects: string;
    recentExperiments: string;
    modelPerformance: string;
    emptyExperiments: string;
    emptyProjects: string;
  };
  common: {
    save: string;
    cancel: string;
    delete: string;
    rename: string;
    export: string;
    import: string;
    apply: string;
    preview: string;
    undo: string;
    restoreOriginal: string;
    rows: string;
    columns: string;
    missing: string;
    duplicates: string;
    memory: string;
    loading: string;
    noDatasetSelected: string;
    goToExplorer: string;
  };
}

export const TRANSLATIONS: Record<Language, TranslationPack> = {
  en: {
    appTitle: "ML Studio AI",
    nav: {
      dashboard: "Dashboard",
      explorer: "Dataset Explorer",
      cleaning: "Data Cleaning",
      visualization: "Visualization Studio",
      builder: "Model Builder",
      training: "Training Center",
      evaluation: "Model Evaluation",
      inference: "Production & Predict",
      nn_studio: "Neural Network Studio",
      nn_chat: "AI Model Chat",
      rag_studio: "RAG Studio",
      assistant: "AI Assistant",
      code: "Code Workspace",
      library: "Model Library",
      learning: "Learning Center",
      settings: "Settings",
      catalog: "Model Catalog",
      specialized: "Specialized ML",
      rl_studio: "RL Studio",
      account: "Account & Billing",
      pricing: "Pricing & Plans",
      admin: "Admin Panel",
    },
    topBar: {
      project: "Project",
      noDataset: "No dataset active",
      noModel: "No model trained",
      searchPlaceholder: "Search views, columns, models...",
      notifications: "Notifications",
      clearAll: "Clear all",
      themeToggle: "Toggle theme",
      newProject: "New Project",
    },
    dashboard: {
      title: "Workspace Overview",
      subtitle: "Live metrics and experiment activity across your Machine Learning projects.",
      totalDatasets: "Datasets",
      trainedModels: "Trained Models",
      experiments: "Experiments",
      lessonsCompleted: "Lessons Completed",
      quickActions: "Quick Actions",
      importDataset: "Import Dataset",
      createProject: "New Project",
      startTraining: "Train Model",
      openLearning: "Learning Center",
      recentProjects: "Projects",
      recentExperiments: "Recent Training Sessions",
      modelPerformance: "Saved Model Summaries",
      emptyExperiments: "No models trained yet. Import a dataset and run your first experiment in the Training Center.",
      emptyProjects: "No projects found.",
    },
    common: {
      save: "Save",
      cancel: "Cancel",
      delete: "Delete",
      rename: "Rename",
      export: "Export",
      import: "Import",
      apply: "Apply Changes",
      preview: "Preview Impact",
      undo: "Undo Last Step",
      restoreOriginal: "Restore Original",
      rows: "Rows",
      columns: "Columns",
      missing: "Missing Values",
      duplicates: "Duplicate Rows",
      memory: "Memory",
      loading: "Loading...",
      noDatasetSelected: "No active dataset in this project. Import a CSV, Excel, JSON, or TXT file in Dataset Explorer first.",
      goToExplorer: "Open Dataset Explorer",
    },
  },
  fa: {
    appTitle: "ام‌ال استودیو هوشمند",
    nav: {
      dashboard: "داشبورد",
      explorer: "کاوشگر داده",
      cleaning: "پاک‌سازی داده",
      visualization: "استودیو نمودار",
      builder: "سازنده مدل",
      training: "مرکز آموزش مدل",
      evaluation: "ارزیابی مدل",
      inference: "استفاده و تولید مدل",
      nn_studio: "استودیو شبکه عصبی",
      nn_chat: "چت با مدل عصبی",
      rag_studio: "استودیو RAG",
      assistant: "دستیار هوش مصنوعی",
      code: "فضای کد پایتون",
      library: "کتابخانه مدل‌ها",
      learning: "مرکز یادگیری",
      settings: "تنظیمات",
      catalog: "کاتالوگ مدل‌ها",
      specialized: "استودیو ML تخصصی",
      rl_studio: "استودیو یادگیری تقویتی",
      account: "حساب و اشتراک",
      pricing: "پلن‌ها و قیمت‌گذاری",
      admin: "پنل مدیریت",
    },
    topBar: {
      project: "پروژه",
      noDataset: "دیتاست فعالی انتخاب نشده",
      noModel: "مدلی آموزش ندیده",
      searchPlaceholder: "جستجو در بخش‌ها، ستون‌ها، مدل‌ها...",
      notifications: "اعلان‌ها",
      clearAll: "پاک کردن همه",
      themeToggle: "تغییر پوسته",
      newProject: "پروژه جدید",
    },
    dashboard: {
      title: "نمای کلی محیط کار",
      subtitle: "آمار واقعی پروژه‌ها، دیتاست‌ها و آزمایش‌های یادگیری ماشین شما.",
      totalDatasets: "دیتاست‌ها",
      trainedModels: "مدل‌های آموزش‌دیده",
      experiments: "آزمایش‌ها",
      lessonsCompleted: "درس‌های تکمیل‌شده",
      quickActions: "اقدامات سریع",
      importDataset: "ورود دیتاست",
      createProject: "پروژه جدید",
      startTraining: "شروع آموزش مدل",
      openLearning: "مرکز یادگیری",
      recentProjects: "پروژه‌ها",
      recentExperiments: "آخرین جلسات آموزش",
      modelPerformance: "خلاصه عملکرد مدل‌ها",
      emptyExperiments: "هنوز مدلی آموزش داده نشده است. یک دیتاست وارد کنید و اولین آموزش را شروع کنید.",
      emptyProjects: "پروژه‌ای یافت نشد.",
    },
    common: {
      save: "ذخیره",
      cancel: "انصراف",
      delete: "حذف",
      rename: "تغییر نام",
      export: "خروجی",
      import: "ورود فایل",
      apply: "اعمال تغییرات",
      preview: "پیش‌نمایش تغییرات",
      undo: "بازگردانی مرحله قبل",
      restoreOriginal: "بازگشت به داده اصلی",
      rows: "سطرها",
      columns: "ستون‌ها",
      missing: "مقادیر گمشده",
      duplicates: "سطرهای تکراری",
      memory: "حافظه",
      loading: "در حال بارگذاری...",
      noDatasetSelected: "دیتاست فعالی وجود ندارد. ابتدا یک فایل CSV، اکسل، JSON یا TXT در کاوشگر داده وارد کنید.",
      goToExplorer: "باز کردن کاوشگر داده",
    },
  },
};
