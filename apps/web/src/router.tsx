import { lazy, Suspense } from "react";
import { PluginPageView } from "@infinite-canvas/workbench/components/plugins/plugin-contributions";
import { createBrowserRouter, Outlet } from "react-router-dom";

import { AnalyticsTracker } from "@/components/layout/analytics-tracker";
import UserLayout from "@infinite-canvas/workbench/layouts/user-layout";

const AssetsPage = lazy(() => import("@infinite-canvas/workbench/pages/assets"));
const CanvasPage = lazy(() => import("@infinite-canvas/workbench/pages/canvas"));
const CanvasProjectPage = lazy(() => import("@infinite-canvas/workbench/pages/canvas/project"));
const CreatePage = lazy(() => import("@infinite-canvas/workbench/pages/create"));
const CreateHistoryPage = lazy(() => import("@infinite-canvas/workbench/pages/create/history"));
const HomePage = lazy(() => import("@infinite-canvas/workbench/pages/home"));
const NotFound = lazy(() => import("@infinite-canvas/workbench/pages/not-found"));
const PromptsPage = lazy(() => import("@infinite-canvas/workbench/pages/prompts"));

export const router = createBrowserRouter([
    {
        element: (
            <UserLayout>
                <AnalyticsTracker />
                <Suspense fallback={<main className="grid h-full place-items-center text-sm text-muted-foreground">正在加载页面…</main>}><Outlet /></Suspense>
            </UserLayout>
        ),
        children: [
            { path: "/extensions/:pageId", element: <PluginPageView /> },
            { path: "/", element: <HomePage /> },
            { path: "/create/history", element: <CreateHistoryPage /> },
            { path: "/create", element: <CreatePage /> },
            { path: "/assets", element: <AssetsPage /> },
            { path: "/prompts", element: <PromptsPage /> },
            { path: "/canvas", element: <CanvasPage /> },
            { path: "/canvas/:id", element: <CanvasProjectPage /> },
            { path: "*", element: <NotFound /> },
        ],
    },
]);
