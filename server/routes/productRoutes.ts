import { Router } from 'express';
import {
  getProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  bulkCreateProducts,
  bulkDeleteProducts,
} from '../controllers/productController';

const router = Router();

router.route('/').get(getProducts).post(createProduct);
router.post('/bulk', bulkCreateProducts);
router.post('/bulk-delete', bulkDeleteProducts);
router.route('/:id').get(getProductById).put(updateProduct).delete(deleteProduct);

export default router;
