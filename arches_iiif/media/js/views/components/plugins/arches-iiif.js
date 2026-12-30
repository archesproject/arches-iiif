import ko from 'knockout';
import { createRouter, createWebHistory } from 'vue-router';
import { createVueApplication } from '@/arches_vue_components/application';

import IiifApp from '@/arches_iiif/IiifApp.vue';
import { routes } from '@/arches_iiif/routes.ts';
import { IIIF_THEME } from '@/arches_iiif/theme.ts';
import '@/arches_iiif/app-base.css';
import ArchesIiifTemplate from 'templates/views/components/plugins/arches-iiif.htm';

const router = createRouter({
    history: createWebHistory(),
    routes,
});

export default ko.components.register('arches-iiif', {
    viewModel: function () {
        createVueApplication({
            component: IiifApp,
            themeConfiguration: IIIF_THEME,
        }).then((vueApp) => {
            vueApp.use(router);
            vueApp.mount('#arches-iiif-mounting-point');
        });
    },
    template: ArchesIiifTemplate,
});
